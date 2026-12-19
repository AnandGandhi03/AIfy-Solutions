# AIfy social studio

Templates and scripts that make AIfy's Instagram posts. Each week's posts are one HTML page of `<section class="slide">` blocks (1080x1350) plus, for reels, a page of `<section class="reel">` scenes (1080x1920) animated with CSS.

- `week1-posts.html`, `week2-posts.html`, `week3-posts.html`: still posts and carousels. Copy one to `weekN-posts.html` and edit the sections.
- `week2-reels.html`: reel scenes. Each scene animates in; `window.__scene(id, t)` shows scene `id` at time `t`.
- `render-stills.mjs <page> <outDir>`: PNG per slide.
- `render-reel.mjs <name> "<id>:<sec>,..." <page> <outDir>`: MP4 reel. End every reel on the `rEND` scene (logo, "AIfy Solutions", aify.solutions, info@aify.solutions).
- `img/`: Geist fonts, logos, Ify poses.

Then convert stills to JPEG (Instagram's API needs JPEG), copy files to `public/social/<yyyy-mm>/`, and add entries to `social/queue.json`. Brand and content rules are in `social/PLAN.md`.

If Playwright's own Chromium can't be downloaded, set `CHROME_PATH` to any Chromium/headless shell binary.
