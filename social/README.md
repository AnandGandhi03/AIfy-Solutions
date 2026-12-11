# Instagram queue

`queue.json` lists posts for @aifysolutions. `.github/workflows/social-publish.yml` checks it every 15 minutes and publishes anything that's due through Meta's official Instagram API. It's free and uses no third-party service. The same setup runs for Croww.

Approving posts: new posts arrive as a pull request. Merging it is the approval. Nothing in a pull request is published until it's merged.

Each entry:

| Field | Meaning |
| --- | --- |
| `id` | Unique name, e.g. `2026-12-09-carousel-3-jobs` |
| `at` | When to post, ISO time with the Vancouver offset (`-07:00`: B.C. stays on UTC-7 all year) |
| `type` | `image`, `reel` or `carousel` |
| `image` / `video` / `images` | Public https URLs. Put files in `public/social/<yyyy-mm>/` so they're served from aify.solutions. Images must be JPEG |
| `caption` | Up to 2,200 characters. Its first line identifies the post, so keep first lines unique |
| `thumbOffsetMs` / `coverUrl` | Optional reel cover |
| `paused` | `true` holds the post |

Rules:

- A post is skipped if the account already has a post with the same first caption line. Re-runs and posts made by hand never double up.
- A post more than 6 hours past its time is skipped with a warning instead of going out late. Move its `at` to post it later.
- Media files must be live on aify.solutions before the post time. Merging deploys them through Netlify within a minute or two.
- Stories aren't queued, and the API can't archive or delete posts. Do those in the app.

## One-time setup (about 20 minutes)

The Instagram account must be a **Business** or **Creator** account.

### Option A: Meta business portfolio (token never expires; recommended)

1. At business.facebook.com, open **Settings → Accounts → Instagram accounts** and make sure @aifysolutions is in your business portfolio.
2. At developers.facebook.com, create an app (type **Business**) in that portfolio and add the **Instagram** product. Then in **Settings → Accounts → Apps**, check the app is listed.
3. **Settings → Users → System users → Add**, role Admin. Then **Assign assets**:
   - the Instagram account @aifysolutions, with **full control**;
   - the app, with full control.
   Skipping either assignment is the usual cause of the error *"Object with ID … does not exist, cannot be loaded due to missing permissions"*.
4. On the system user, **Generate token**: pick the app, expiry **Never**, and tick `instagram_basic` and `instagram_content_publish` (add `pages_show_list` and `business_management` if they're offered). Copy the token.
5. Find the Instagram account ID: at developers.facebook.com/tools/explorer, paste the token and run `me/accounts?fields=instagram_business_account` (or `GET /{business-id}/instagram_accounts`). It's a long number starting with `178`.
6. In this repo on GitHub, **Settings → Secrets and variables → Actions**:
   - **Secrets** tab: `IG_ACCESS_TOKEN` = the token;
   - **Variables** tab: `IG_USER_ID` = the Instagram account ID.
7. Test: **Actions → Instagram posts → Run workflow**, tick *dry run*. The log should name @aifysolutions and list what it would publish.

### Option B: Instagram login (token lasts 60 days)

1. In the app, add the **Instagram** product with **API setup with Instagram login**, then under **Generate access tokens** add @aifysolutions, log in, and copy the token.
2. Save it as the secret `IG_ACCESS_TOKEN`. Leave `IG_USER_ID` unset.
3. Optional, keeps the token alive: create a fine-grained GitHub token with **Secrets: read and write** on this repo only and save it as the secret `SECRETS_PAT`. The Monday refresh then saves the extended token by itself. Without it, paste a new token every 60 days.

## TikTok

TikTok posts go to AIfy's TikTok inbox as drafts (the owner taps Post). Send one by hand with the "TikTok draft" workflow (Actions tab): type `video` and a URL like `https://aify.solutions/social/2026-12/reel-voicemail.mp4`, or type `photo` with comma-separated JPG URLs plus a title and caption. Setup details are in the main README under "TikTok drafts".
