import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import { spawn } from 'node:child_process'; import fs from 'node:fs';
const [n,...a]=process.argv.slice(2);const ep=JSON.parse(fs.readFileSync(n+'/ep.json')),act=JSON.parse(fs.readFileSync(n+'/act.json'));
const b=await chromium.launch(); const p=await b.newPage({viewport:{width:1080,height:1920}});p.on('pageerror',e=>console.log('ERR',e.message));
await p.goto('file://'+process.cwd()+'/reel.html');await p.evaluate(([e,a])=>init(e,a),[ep,act]);await p.waitForTimeout(300);
if(a.length){for(const t of a){await p.evaluate(x=>render(x),+t);await p.screenshot({path:`${n}/s_${t}.jpg`,type:'jpeg',quality:85})}}
else{const N=Math.round(ep.D*30);const f=spawn('ffmpeg',['-v','error','-y','-f','image2pipe','-c:v','mjpeg','-r','30','-i','-','-c:v','libx264','-preset','medium','-crf','18','-maxrate','9M','-bufsize','14M','-pix_fmt','yuv420p',n+'/v.mp4'],{stdio:['pipe','inherit','inherit']});
 for(let i=0;i<N;i++){await p.evaluate(x=>render(x),i/30);const j=await p.screenshot({type:'jpeg',quality:94});if(!f.stdin.write(j))await new Promise(r=>f.stdin.once('drain',r))}f.stdin.end();await new Promise(r=>f.on('close',r))}
await b.close();
