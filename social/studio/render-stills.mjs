// Render every <section class="slide"> in a page to PNG.
// node render-stills.mjs <page.html> <outDir>   (needs Playwright: npm i -g playwright, or NODE_PATH to it)
import { createRequire } from 'module';
import { mkdirSync } from 'fs';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = createRequire(process.env.PLAYWRIGHT_ROOT || '/usr/lib/node_modules/')('playwright')); }
const [,, page = 'week2-posts.html', outDir = 'out'] = process.argv;
mkdirSync(outDir, { recursive: true });
const b = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const p = await b.newPage({ viewport: { width: 1080, height: 1350 } });
await p.goto(new URL('./' + page, import.meta.url).href); await p.evaluate(() => document.fonts.ready);
const ids = await p.$$eval('section.slide:not(.reel)', s => s.map(x => x.id));
for (const id of ids) await p.locator('#' + id).screenshot({ path: `${outDir}/${id}.png` });
console.log('rendered', ids.join(' ')); await b.close();
