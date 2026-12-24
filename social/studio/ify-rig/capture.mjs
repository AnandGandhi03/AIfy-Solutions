import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import { spawn } from 'node:child_process'; import fs from 'node:fs';
const b=await chromium.launch(); const p=await b.newPage({viewport:{width:1080,height:1920}});
p.on('pageerror',e=>console.log('ERR',e.message));
await p.goto('file://'+process.cwd()+'/dm3.html'); await p.evaluate(()=>window.ready); await p.waitForTimeout(300);
const a=process.argv.slice(2);
if(a.length){ for(const t of a){ await p.evaluate(x=>render(x),+t); await p.screenshot({path:`s_${t}.jpg`,type:'jpeg',quality:85}); } }
else { const FPS=30,D=29.5,N=Math.round(D*FPS);
 const f=spawn('ffmpeg',['-v','error','-y','-f','image2pipe','-c:v','mjpeg','-r',''+FPS,'-i','-','-c:v','libx264','-preset','medium','-crf','17','-pix_fmt','yuv420p','-r',''+FPS,'v3.mp4'],{stdio:['pipe','inherit','inherit']});
 for(let i=0;i<N;i++){ await p.evaluate(x=>render(x),i/FPS); const j=await p.screenshot({type:'jpeg',quality:95}); if(!f.stdin.write(j)) await new Promise(r=>f.stdin.once('drain',r)); }
 f.stdin.end(); await new Promise(r=>f.on('close',r)); }
await b.close();
