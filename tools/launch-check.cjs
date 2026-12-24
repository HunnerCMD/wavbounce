'use strict';
// Read-only: lists what still stands between this checkout and selling Pro.
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const {purchaseUrl}=require('../desktop/store.cjs'),{loadPrivateKey}=require('./issue-license.cjs'),{settings}=require('./release-mac.cjs');
const root=path.resolve(__dirname,'..'),pkg=require('../package.json');
const attempt=fn=>{try{const detail=fn();return {ok:true,detail:detail||''};}catch(error){return {ok:false,detail:error.message};}};
const must=(ok,message)=>{if(!ok)throw new Error(message);};
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
function checks(env=process.env){return [
  ['Store page',()=>{must(purchaseUrl(),'PURCHASE_URL in desktop/store.cjs is empty or not an https address.');return purchaseUrl();}],
  ['License signing key',()=>{loadPrivateKey();return 'matches the app';}],
  ['Mac signing and notarization',()=>{const {problems}=settings(env);must(!problems.length,problems.join(' '));if(process.platform==='darwin'){const found=spawnSync('security',['find-identity','-v','-p','codesigning'],{encoding:'utf8'}).stdout||'';must(found.split('\n').some(line=>line.includes('Developer ID Application:')&&line.includes(env.WAVBOUNCE_SIGN_IDENTITY)),'No matching Developer ID Application certificate in the keychain.');}}],
  ['New version number',()=>{const tag=`v${pkg.version}`,found=spawnSync('git',['tag','-l',tag],{cwd:root,encoding:'utf8'});must(!found.error&&found.status===0,'Could not read git tags.');must(!found.stdout.trim(),`${tag} is already tagged. Pro keys in the WB2 format need a newer build than 0.5.1.`);must(pkg.version!=='0.5.1','0.5.1 is already published and cannot read WB2 keys. Raise the version.');must(pkg.build.directories.output===`release/${pkg.version}`,'build.directories.output does not match the version.');return pkg.version;}],
  ['README',()=>{must(!/Purchases aren't open yet|aren't signed by a known publisher|not notarized or code-signed/.test(read('README.md')),'README still says purchases are closed or builds are unsigned.');}],
];}
function main(){
  let open=0;
  for(const [name,fn] of checks()){const {ok,detail}=attempt(fn);if(!ok)open++;console.log(`${ok?'ready':'TO DO'}  ${name}${detail?`: ${detail}`:''}`);}
  console.log(open?`${open} left before launch. Windows signing and the hands-on tests in docs/ACCEPTANCE.md are not checked here.`:'These checks pass. Windows signing and docs/ACCEPTANCE.md still need a person.');
  if(open)process.exitCode=1;
}
if(require.main===module)main();
module.exports={checks,attempt};
