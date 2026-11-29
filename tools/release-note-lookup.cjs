'use strict';
// Historical release notes are consolidated in CHANGELOG.md. Keep legacy
// finalizers usable without maintaining dozens of duplicate root files.
const fs=require('fs'),path=require('path');
function read(root,version){
  if(!/^8\.\d+\.\d+$/.test(version))throw new Error('Invalid release version');
  const text=fs.readFileSync(path.join(root,'CHANGELOG.md'),'utf8');
  const escaped=version.replaceAll('.','\\.');
  const match=text.match(new RegExp('^## '+escaped+'\\s*\\r?\\n([\\s\\S]*?)(?=^## 8\\.\\d+\\.\\d+\\s*$|$(?![\\s\\S]))','m'));
  if(!match)throw new Error('Release note not found in CHANGELOG.md: '+version);
  return '# Ripple '+version+'\n\n'+match[1].trim()+'\n';
}
module.exports={read};
