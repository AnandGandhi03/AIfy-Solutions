// Record a reel from <section class="reel"> scenes in an animated page (see week2-reels.html).
// node render-reel.mjs <name> "<sceneId>:<seconds>,..." <page.html> <outDir>
// 1080x1920, 30 fps, H.264 + silent AAC (Instagram-friendly). Needs ffmpeg and Playwright.
import { createRequire } from 'module';
import { spawn } from 'child_process';
import { mkdirSync } from 'fs';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = createRequire(process.env.PLAYWRIGHT_ROOT || '/usr/lib/node_modules/')('playwright')); }
const [,, name, spec, page = 'week2-reels.html', outDir = 'out'] = process.argv;
mkdirSync(outDir, { recursive: true });
const scenes = spec.split(',').map(x => { const [id, d] = x.split(':'); return { id, d: +d }; });
const b = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const p = await b.newPage({ viewport: { width: 1080, height: 1920 } });
await p.goto(new URL('./' + page, import.meta.url).href); await p.evaluate(() => document.fonts.ready);
const fps = 30;
const ff = spawn('ffmpeg', ['-y','-loglevel','error','-f','image2pipe','-framerate',String(fps),'-i','-','-f','lavfi','-i','anullsrc=r=44100:cl=stereo','-shortest','-c:v','libx264','-preset','veryfast','-crf','20','-pix_fmt','yuv420p','-c:a','aac','-b:a','128k','-movflags','+faststart',`${outDir}/${name}.mp4`], { stdio: ['pipe','inherit','inherit'] });
for (const s of scenes) for (let f = 0; f < s.d * fps; f++) {
  await p.evaluate(([id, t]) => window.__scene(id, t), [s.id, f / fps]);
  const buf = await p.screenshot({ type: 'jpeg', quality: 92 });
  if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
}
ff.stdin.end(); await new Promise(r => ff.on('close', r)); await b.close(); console.log('rendered', `${outDir}/${name}.mp4`);
