'use strict';
// Where "Buy WavBounce Pro" sends people. Empty until a store page is live; the app then shows
// "Pro purchases open soon" instead of a button.
const PURCHASE_URL='';
// Only a plain https page may be handed to the system browser.
function purchaseUrl(value=PURCHASE_URL){
  let url;try{url=new URL(value);}catch{return '';}
  return url.protocol==='https:'&&url.hostname.includes('.')&&!url.username&&!url.password?url.href:'';
}
module.exports={PURCHASE_URL,purchaseUrl};
