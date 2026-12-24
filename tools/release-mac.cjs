'use strict';
// Build, sign, notarize, staple, zip and check both Mac apps. electron-builder only warns when it
// skips notarization, so this checks the credentials first and the finished app afterwards.
const path=require('node:path'),fs=require('node:fs'),{spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),pkg=require('../package.json');
const CREDENTIALS=[['APPLE_KEYCHAIN_PROFILE'],['APPLE_API_KEY','APPLE_API_KEY_ID','APPLE_API_ISSUER'],['APPLE_ID','APPLE_APP_SPECIFIC_PASSWORD','APPLE_TEAM_ID']];
function settings(env=process.env){
  const problems=[],identity=(env.WAVBOUNCE_SIGN_IDENTITY||'').trim();
  if(!identity)problems.push('Set WAVBOUNCE_SIGN_IDENTITY to the name on your Developer ID Application certificate, for example "Your Name (TEAMID)".');
  else if(/^(Developer ID|Apple |Mac Developer|3rd Party)/.test(identity))problems.push('WAVBOUNCE_SIGN_IDENTITY must be only the name and team, without the "Developer ID Application:" prefix.');
  if(!CREDENTIALS.some(set=>set.every(name=>env[name])))problems.push(`Set notarization credentials: ${CREDENTIALS.map(set=>set.join(' + ')).join(', or ')}.`);
  return {identity,problems};
}
function plan(identity,release){
  return [['arm64','mac-arm64'],['x64','mac']].map(([arch,folder])=>{
    const app=path.join(release,folder,'WavBounce.app'),zip=path.join(release,`WavBounce-${pkg.version}-mac-${arch}.zip`);
    return {arch,app,zip,steps:[
      ['npx',['electron-builder','--mac','dir',`--${arch}`,`-c.mac.identity=${identity}`,'-c.mac.notarize=true','-c.forceCodeSigning=true']],
      [process.execPath,['tools/verify-mac-signature.cjs',app,'--arch',arch,'--require-certificate','--require-notarized']],
      ['ditto',['-c','-k','--sequesterRsrc','--keepParent',app,zip]],
      [process.execPath,['tools/verify-mac-signature.cjs',zip,'--arch',arch,'--require-certificate','--require-notarized']],
    ]};
  });
}
function main(){
  const dry=process.argv.includes('--dry-run'),{identity,problems}=settings();
  if(process.platform!=='darwin'&&!dry)problems.unshift('Mac releases can only be built on a Mac.');
  if(problems.length){for(const problem of problems)console.error(`- ${problem}`);process.exitCode=1;return;}
  const release=path.resolve(root,pkg.build.directories.output);
  for(const {arch,zip,steps} of plan(identity,release)){
    if(fs.existsSync(zip)&&!dry)throw new Error(`${zip} already exists. Move it away first; ditto would replace a build you may have published.`);
    for(const [command,args] of steps){
      console.log(`[${arch}] ${path.basename(command)} ${args.join(' ')}`);
      if(dry)continue;
      const result=spawnSync(command,args,{cwd:root,stdio:'inherit'});
      if(result.error)throw result.error;
      if(result.status!==0)throw new Error(`Stopped: that step failed for ${arch}. Nothing was published.`);
    }
  }
  if(!dry)console.log(`Signed and notarized builds are in ${release}`);
}
if(require.main===module){try{main();}catch(error){console.error(error.message);process.exitCode=1;}}
module.exports={settings,plan};
