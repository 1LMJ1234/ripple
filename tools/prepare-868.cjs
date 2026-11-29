'use strict';
const fs=require('fs');
const pkg=JSON.parse(fs.readFileSync('package.json','utf8'));pkg.version='8.68.0';pkg.build.directories.output='dist/release-8.68.0';fs.writeFileSync('package.json',JSON.stringify(pkg,null,2)+'\n');
const lock=JSON.parse(fs.readFileSync('package-lock.json','utf8'));lock.version=pkg.version;lock.packages[''].version=pkg.version;fs.writeFileSync('package-lock.json',JSON.stringify(lock,null,2)+'\n');
let generator=fs.readFileSync('tools/make-868-qa.cjs','utf8');generator=generator.replace('p=getComputedStyle(n,"::before")','p=getComputedStyle(document.getElementById("immersiveScrim"))');fs.writeFileSync('tools/make-868-qa.cjs',generator);
let all=fs.readFileSync('artifacts/visual-audit/verify-all.js','utf8');if(!all.includes('experience-868-verify'))all=all.replace('const suites = [',"const suites = [\n  {name:'Integrated captions, coherent menus and persistent first-use guide',file:'experience-868-verify.js',marker:'SUMMARY'},");all=all.replace('env: { ...process.env, ...(suite.env || {}) }','env: { ...process.env, RIPPLE_SKIP_GUIDE: \'1\', ...(suite.env || {}) }');fs.writeFileSync('artifacts/visual-audit/verify-all.js',all);
let release=fs.readFileSync('tools/release-867.cjs','utf8').replaceAll('8.67','8.68').replaceAll('867','868');release=release.replace("env:{...process.env,...env}","env:{...process.env,RIPPLE_SKIP_GUIDE:'1',...env}");fs.writeFileSync('tools/release-868.cjs',release);
let final=fs.readFileSync('tools/finalize-867.cjs','utf8').replaceAll('8.67','8.68').replaceAll('867','868');
// The retained optical suite is versioned separately from this new experience suite.
final=final.replaceAll('optical-868','optical-867').replace('report.results.length===19','report.results.length===20');
final=final.replace("const immersive=read(","const experience=read('artifacts/visual-audit/experience-868-verify.json');assert(experience.packaged&&experience.results.length===37&&experience.results.every(r=>r.ok),'Integrated experience and startup persistence must pass');\nconst immersive=read(");
final=final.replace("opticalVerification:optical,","experienceVerification:experience,opticalVerification:optical,").replace('optical:optical.results.length,','experience:experience.results.length,optical:optical.results.length,');
final=final.replace('docs/optical-foundations-8.68.md','docs/listening-experience-8.68.md');fs.writeFileSync('tools/finalize-868.cjs',final);
