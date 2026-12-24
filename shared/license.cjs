'use strict';
// Offline Ed25519 license verification. No network call, no server, constant work per key.
const crypto=require('node:crypto');
const VERSION=1;
const PRODUCT='pro';
const MAX_INPUT=4096;
// WB2 is the compact format for stores that hand out pre-made keys and cap their length: 6 payload
// bytes (issue day, serial) plus the signature is always 98 characters. The signed message is
// prefixed so a WB2 signature can never stand in for anything else signed with the same key.
const COMPACT_PREFIX='WB2-';
const COMPACT_DOMAIN=Buffer.from('wavbounce-license\0'+PRODUCT+'\0'+'2\0');
const COMPACT_EPOCH=Date.UTC(2026,0,1),DAY=86400000;
// Public half of the owner's signing key (private key: ~/.wavbounce/license-signing-key.pem, outside the repo).
// Replacing this value retires every license signed with the previous key.
const PUBLIC_KEY_B64URL='9uCVmHUfqB9fTwqiZcLUmOye60iFcPKsf84FerIJ4Iw';
function publicKey(b64url){
  return crypto.createPublicKey({key:Buffer.concat([Buffer.from('302a300506032b6570032100','hex'),Buffer.from(b64url,'base64url')]),format:'der',type:'spki'});
}
function compactMessage({serial,issued}){
  const day=Math.floor((issued-COMPACT_EPOCH)/DAY);
  if(!Number.isInteger(serial)||serial<0||serial>0xffffffff)throw new Error('Serial must be a 32-bit number.');
  if(!Number.isInteger(day)||day<0||day>0xffff)throw new Error('Issue date is out of range.');
  const payload=Buffer.alloc(6);payload.writeUInt16BE(day,0);payload.writeUInt32BE(serial,2);
  return {payload,message:Buffer.concat([COMPACT_DOMAIN,payload])};
}
function signCompact(privateKey,{serial,issued=Date.now()}){
  const {payload,message}=compactMessage({serial,issued});
  return COMPACT_PREFIX+Buffer.concat([payload,crypto.sign(null,message,privateKey)]).toString('base64url');
}
function verifyCompact(body,trusted){
  const bytes=Buffer.from(body,'base64url');
  // The last character carries spare bits, so accept only the one canonical spelling.
  if(bytes.length!==70||bytes.toString('base64url')!==body)return {valid:false,reason:'Malformed license key.'};
  const payload=bytes.subarray(0,6);
  if(!crypto.verify(null,Buffer.concat([COMPACT_DOMAIN,payload]),publicKey(trusted),bytes.subarray(6)))return {valid:false,reason:'This license key was altered or is not genuine.'};
  return {valid:true,payload:{v:2,product:PRODUCT,id:payload.subarray(2).toString('hex'),issued:new Date(COMPACT_EPOCH+payload.readUInt16BE(0)*DAY).toISOString()}};
}
// Email clients and store receipts wrap long keys, so ignore any whitespace inside one.
const normalize=key=>typeof key==='string'?key.replace(/\s+/g,''):key;
// `trusted` exists so tests can sign with a per-run key; the app always uses the embedded key.
function verify(key,trusted=PUBLIC_KEY_B64URL){
  if(typeof key!=='string'||!key.length||key.length>MAX_INPUT)return {valid:false,reason:'Malformed license key.'};
  key=normalize(key);
  const compact=/^WB2-([A-Za-z0-9_-]{94})$/.exec(key);
  if(compact)return verifyCompact(compact[1],trusted);
  const match=/^WB1-([A-Za-z0-9_-]{1,2800})\.([A-Za-z0-9_-]{86})$/.exec(key);
  if(!match)return {valid:false,reason:'Malformed license key.'};
  const [,payloadPart,sigPart]=match;
  let payloadBytes,signature;
  try{payloadBytes=Buffer.from(payloadPart,'base64url');signature=Buffer.from(sigPart,'base64url');}
  catch{return {valid:false,reason:'Malformed license key.'};}
  if(!payloadBytes.length||payloadBytes.length>2048||signature.length!==64)return {valid:false,reason:'Malformed license key.'};
  let signatureValid;
  try{signatureValid=crypto.verify(null,payloadBytes,publicKey(trusted),signature);}
  catch{return {valid:false,reason:'Malformed license key.'};}
  if(!signatureValid)return {valid:false,reason:'This license key was altered or is not genuine.'};
  let payload;
  try{payload=JSON.parse(payloadBytes.toString('utf8'));}catch{return {valid:false,reason:'Malformed license key.'};}
  if(!payload||typeof payload!=='object'||Array.isArray(payload))return {valid:false,reason:'Malformed license key.'};
  if(payload.v!==VERSION)return {valid:false,reason:'This license key is for a different version of WavBounce.'};
  if(payload.product!==PRODUCT)return {valid:false,reason:'This license key is not for WavBounce Pro.'};
  if(typeof payload.id!=='string'||!payload.id||payload.id.length>128)return {valid:false,reason:'Malformed license key.'};
  if(payload.name!==undefined&&(typeof payload.name!=='string'||!payload.name.length||payload.name.length>80))return {valid:false,reason:'Malformed license key.'};
  if(typeof payload.issued!=='string'||payload.issued.length>40||Number.isNaN(Date.parse(payload.issued)))return {valid:false,reason:'Malformed license key.'};
  return {valid:true,payload};
}
module.exports={verify,normalize,signCompact,VERSION,PRODUCT,PUBLIC_KEY_B64URL};
