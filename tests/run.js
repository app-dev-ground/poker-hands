// Runs every test file. node tests/run.js
const {execFileSync}=require('child_process'),path=require('path');let bad=0;
for(const f of ['engine.test.js','typed.test.js','security.test.js']){try{process.stdout.write(execFileSync(process.execPath,[path.join(__dirname,f)]).toString())}catch(e){bad++;process.stdout.write((e.stdout||'').toString())}}
if(bad){console.log(`${bad} test file(s) failed`);process.exit(1)}
