'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const License=require('../shared/license.cjs'),{Entitlement}=require('../desktop/entitlement.cjs'),{purchaseUrl}=require('../desktop/store.cjs');
const Issue=require('../tools/issue-license.cjs'),{settings,plan}=require('../tools/release-mac.cjs');
const pair=crypto.generateKeyPairSync('ed25519'),PUB=Issue.publicKeyB64Url(pair.publicKey);
const compact=(options={})=>License.signCompact(pair.privateKey,{serial:0xdeadbeef,...options});
function workspace(t){
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'wavbounce-license-'));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  const file=path.join(directory,'key.pem');fs.writeFileSync(file,pair.privateKey.export({format:'pem',type:'pkcs8'}),{mode:0o600});
  return {directory,file};
}

test('a compact key fits a 100-character store limit and keeps its serial and date',()=>{
  const key=compact({issued:Date.UTC(2027,0,15,18)});assert.equal(key.length,98);
  const {valid,payload}=License.verify(key,PUB);
  assert.equal(valid,true);assert.equal(payload.product,'pro');assert.equal(payload.id,'deadbeef');assert.equal(payload.issued,'2027-01-15T00:00:00.000Z');
  assert.equal(License.verify(key).valid,false,'the shipped app only trusts the owner');
});
test('changing any character of a compact key is rejected',()=>{
  const key=compact();
  for(let i=4;i<key.length;i++)for(const c of 'AB_z')if(key[i]!==c)assert.equal(License.verify(key.slice(0,i)+c+key.slice(i+1),PUB).valid,false,`character ${i}`);
  for(const bad of [key+'A',key.slice(0,-1),key.replace('WB2','WB1'),key.replace('WB2','WB3')])assert.equal(License.verify(bad,PUB).valid,false);
});
test('a signature over a bare payload cannot pass as a compact key',()=>{
  const payload=Buffer.alloc(6,1);
  assert.equal(License.verify('WB2-'+Buffer.concat([payload,crypto.sign(null,payload,pair.privateKey)]).toString('base64url'),PUB).valid,false);
});
test('out-of-range serials and dates are refused when signing',()=>{
  for(const options of [{serial:-1},{serial:2**32},{serial:1.5},{issued:Date.UTC(2025,11,31)},{issued:Date.UTC(2300,0,1)},{issued:NaN}])assert.throws(()=>compact(options),/Serial|date/);
});
test('a key wrapped by an email client still activates and is saved unwrapped',async t=>{
  const {directory}=workspace(t),key=compact(),wrapped=`  ${key.slice(0,40)}\r\n ${key.slice(40)}\n`;
  const entitlement=new Entitlement(directory,{publicKey:PUB});assert.equal((await entitlement.activate(wrapped)).pro,true);
  assert.equal(JSON.parse(fs.readFileSync(path.join(directory,'pro-license.json'),'utf8')).key,key);
  assert.equal((await new Entitlement(directory,{publicKey:PUB}).load()).pro,true);
});
test('batches hold only valid, unique keys and never reuse a serial',t=>{
  const {directory,file}=workspace(t),options={directory,file,trusted:PUB};
  const first=Issue.batch({count:40,...options}),second=Issue.batch({count:40,...options}),all=[...first.keys,...second.keys];
  assert.equal(new Set(all).size,80);assert.ok(all.every(key=>key.length===98&&License.verify(key,PUB).valid));
  assert.equal(fs.readFileSync(first.file,'utf8').trim().split('\n').length,40);
  assert.equal(fs.readFileSync(path.join(directory,'issued.csv'),'utf8').trim().split('\n').length,81);
  if(process.platform!=='win32')assert.equal(fs.statSync(first.file).mode&0o777,0o600);
  for(const count of [0,-1,1.5,NaN,10001])assert.throws(()=>Issue.batch({count,...options}),/count/);
  assert.throws(()=>Issue.batch({count:1,...options,directory:path.join(__dirname,'keys')}),/inside the repository/);
});
test('a signing key the app does not trust cannot issue anything',t=>{
  const {directory,file}=workspace(t);
  assert.throws(()=>Issue.batch({count:1,directory,file}),/does not match/);assert.throws(()=>Issue.issue({file}),/does not match/);
  assert.equal(fs.existsSync(path.join(directory,'batches')),false);
});
test('only a plain https store page can be opened',()=>{
  assert.equal(purchaseUrl('https://store.example/wavbounce'),'https://store.example/wavbounce');
  for(const bad of ['','http://store.example','file:///etc/passwd','javascript:alert(1)','https://user:pass@store.example','https://localhost',undefined])assert.equal(purchaseUrl(bad||''),'');
});
test('a Mac release needs a Developer ID name and one full set of notarization credentials',()=>{
  const id={WAVBOUNCE_SIGN_IDENTITY:'Test Person (TEAM123456)'};
  assert.equal(settings({}).problems.length,2);assert.equal(settings(id).problems.length,1);
  assert.equal(settings({...id,APPLE_ID:'a',APPLE_TEAM_ID:'b'}).problems.length,1,'a partial set is not enough');
  assert.equal(settings({...id,APPLE_KEYCHAIN_PROFILE:'p'}).problems.length,0);
  assert.match(settings({WAVBOUNCE_SIGN_IDENTITY:'Developer ID Application: Test',APPLE_KEYCHAIN_PROFILE:'p'}).problems[0],/prefix/);
  const builds=plan('Test','/release');assert.deepEqual(builds.map(b=>b.arch),['arm64','x64']);
  for(const {steps} of builds)assert.equal(steps.filter(([,args])=>args.includes('--require-notarized')).length,2,'the app and its zip are both checked');
});
test('the command line refuses a wrong signing key before writing anything',{skip:process.platform==='win32'},t=>{
  const {directory}=workspace(t),run=(...args)=>spawnSync(process.execPath,[path.join(__dirname,'../tools/issue-license.cjs'),...args],{encoding:'utf8',env:{...process.env,HOME:directory}});
  assert.match(run('batch','--count','5').stderr,/No signing key/);
  assert.equal(run('init').status,0);
  const refused=run('batch','--count','5');assert.equal(refused.status,1);assert.match(refused.stderr,/does not match/);
  assert.equal(fs.existsSync(path.join(directory,'.wavbounce','batches')),false);
});
