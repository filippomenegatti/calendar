// Le intestazioni che Cloudflare aggiunge a ogni file (blocco "/*" di web/_headers), per provare l'app con la stessa Content-Security-Policy
const fs = require('fs'), path = require('path');
const out = {}; let on = false;
for (const l of fs.readFileSync(path.resolve(__dirname, '..', 'web', '_headers'), 'utf8').split(/\r?\n/)) {
  if (/^\S/.test(l)) on = l.trim() === '/*';
  else if (on && l.trim()) { const i = l.indexOf(':'); out[l.slice(0, i).trim()] = l.slice(i + 1).trim(); }
}
if (!out['Content-Security-Policy']) throw new Error('web/_headers: manca la Content-Security-Policy');
module.exports = out;
