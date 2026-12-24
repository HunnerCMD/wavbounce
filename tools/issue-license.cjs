'use strict';
// Offline license signing tool. Never run this against the repo's own directory tree —
// the private signing key must live outside git, in the owner's home directory.
const crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const License=require('../shared/license.cjs');
const REPO_ROOT=path.resolve(__dirname,'..');
const KEY_DIR=path.join(os.homedir(),'.wavbounce');
const KEY_FILE=path.join(KEY_DIR,'license-signing-key.pem');
const MAX_BATCH=10000;
function refuseInsideRepo(target){
  const resolved=path.resolve(target);
  if(resolved===REPO_ROOT||resolved.startsWith(REPO_ROOT+path.sep))throw new Error(`Refusing to write private license material inside the repository: ${resolved}`);
}
function publicKeyB64Url(publicKey){return publicKey.export({format:'der',type:'spki'}).subarray(-32).toString('base64url');}
function init(){
  refuseInsideRepo(KEY_FILE);
  fs.mkdirSync(KEY_DIR,{recursive:true,mode:0o700});
  if(fs.existsSync(KEY_FILE))throw new Error(`Refusing to overwrite the existing signing key at ${KEY_FILE}. A new key invalidates every license already issued with the old one; move or delete that file first if that is really what you want.`);
  const {privateKey,publicKey}=crypto.generateKeyPairSync('ed25519');
  fs.writeFileSync(KEY_FILE,privateKey.export({format:'pem',type:'pkcs8'}),{mode:0o600});
  fs.chmodSync(KEY_FILE,0o600);
  console.log(`Signing key written to ${KEY_FILE} (mode 0600). Keep it private; never commit it.`);
  console.log('Paste this value into shared/license.cjs as PUBLIC_KEY_B64URL:');
  console.log(publicKeyB64Url(publicKey));
}
// A key signed by anything but the app's own signer is worthless to the buyer, so stop here
// rather than sell it.
function loadPrivateKey({file=KEY_FILE,trusted=License.PUBLIC_KEY_B64URL}={}){
  if(!fs.existsSync(file))throw new Error(`No signing key at ${file}. If you have issued keys before, use the computer that holds it. Only for a brand-new signer: node tools/issue-license.cjs init`);
  const privateKey=crypto.createPrivateKey(fs.readFileSync(file,'utf8'));
  if(publicKeyB64Url(crypto.createPublicKey(privateKey))!==trusted)throw new Error(`The signing key at ${file} does not match the public key in shared/license.cjs, so the app would reject every key it signs.`);
  return privateKey;
}
function confirm(key,trusted){const result=License.verify(key,trusted);if(!result.valid)throw new Error(`Refusing to hand out a key the app would reject: ${result.reason}`);return result.payload;}
function issue({name,...options}={}){
  const privateKey=loadPrivateKey(options);
  const payload={v:1,product:'pro',id:crypto.randomUUID(),...(name?{name}:{}),issued:new Date().toISOString()};
  const payloadBytes=Buffer.from(JSON.stringify(payload));
  const signature=crypto.sign(null,payloadBytes,privateKey);
  const key=`WB1-${payloadBytes.toString('base64url')}.${signature.toString('base64url')}`;
  confirm(key,options.trusted);
  console.log(key);
  return key;
}
// One key per line, ready to upload to a store that gives each buyer the next unused key.
// issued.csv remembers every serial so two batches can never contain the same key.
function batch({count,directory=KEY_DIR,...options}){
  if(!Number.isInteger(count)||count<1||count>MAX_BATCH)throw new Error(`--count must be 1-${MAX_BATCH}.`);
  refuseInsideRepo(directory);
  const privateKey=loadPrivateKey(options);
  const ledger=path.join(directory,'issued.csv'),folder=path.join(directory,'batches');
  const used=new Set(fs.existsSync(ledger)?fs.readFileSync(ledger,'utf8').split('\n').slice(1).filter(Boolean).map(line=>line.split(',')[0]):[]);
  const keys=[],rows=[],stamp=new Date().toISOString().replace(/[:.]/g,'-'),file=path.join(folder,`pro-keys-${stamp}-${count}.txt`);
  while(keys.length<count){
    const serial=crypto.randomBytes(4).readUInt32BE(0),id=serial.toString(16).padStart(8,'0');
    if(used.has(id))continue;
    used.add(id);
    const key=License.signCompact(privateKey,{serial}),payload=confirm(key,options.trusted);
    keys.push(key);rows.push(`${id},${payload.issued.slice(0,10)},${path.basename(file)}`);
  }
  fs.mkdirSync(folder,{recursive:true,mode:0o700});
  // Ledger first: a crash between the two writes wastes serials instead of risking a repeat.
  if(!fs.existsSync(ledger))fs.writeFileSync(ledger,'serial,issued,batch\n',{mode:0o600});
  fs.appendFileSync(ledger,rows.join('\n')+'\n');
  fs.writeFileSync(file,keys.join('\n')+'\n',{mode:0o600,flag:'wx'});
  console.log(`${count} keys (${keys[0].length} characters each) written to ${file}`);
  console.log('Upload that file to the store, then treat it like cash: anyone holding a key can use it.');
  return {file,keys};
}
function parseArgs(argv){const out={};for(let i=0;i<argv.length;i++){if(argv[i]==='--name')out.name=argv[++i];if(argv[i]==='--count')out.count=Number(argv[++i]);}return out;}
function main(){
  const [,,command,...rest]=process.argv;
  if(command==='init')return init();
  if(command==='check'){loadPrivateKey();console.log('The signing key on this computer matches the app.');return;}
  if(command==='batch')return batch({count:parseArgs(rest).count});
  if(command==='issue'){
    const {name}=parseArgs(rest);
    if(name!==undefined&&(typeof name!=='string'||!name.trim()||name.length>80))throw new Error('--name must be 1-80 characters.');
    return issue({name:name?.trim()});
  }
  console.error('Usage: node tools/issue-license.cjs init | check | issue --name "Buyer Name" | batch --count 100');
  process.exitCode=1;
}
if(require.main===module){try{main();}catch(error){console.error(error.message);process.exitCode=1;}}
module.exports={init,issue,batch,loadPrivateKey,publicKeyB64Url,KEY_FILE,KEY_DIR};
