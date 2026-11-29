'use strict';
const fs=require('fs');const p='artifacts/visual-audit/immersive-8661-verify.js';let s=fs.readFileSync(p,'utf8');
s=s.replace("await wait(500);","await wait(500);await app.ev('EntryMotion.finished');");
s=s.replace('getComputedStyle(document.querySelector("#focusLyricMain .lyric-unit"))','getComputedStyle(document.getElementById("focusLyricMain"))');
fs.writeFileSync(p,s);
