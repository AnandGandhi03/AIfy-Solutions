// Weekly: extends the Instagram token (long-lived tokens last 60 days) and saves
// the new one back to the repo secret. Needs SECRETS_PAT (a fine-grained token
// with "Secrets: read and write" on this repo); without it, the run only warns
// when the token is getting old.
import { execFileSync } from 'node:child_process';
import { client } from './publish.mjs';

const token = process.env.IG_ACCESS_TOKEN;
if (!token) { console.log('::notice title=Instagram::IG_ACCESS_TOKEN is not set; nothing to refresh.'); process.exit(0); }
if (process.env.IG_USER_ID) { console.log('::notice title=Instagram::System-user token (IG_USER_ID set) never expires; nothing to refresh.'); process.exit(0); }
const { access_token, expires_in } = await client({ token }).refresh();
const days = Math.round(expires_in / 86400);
if (!process.env.SECRETS_PAT) {
  console.log(`::warning title=Instagram token::Refreshed, valid ${days} more days, but SECRETS_PAT isn't set so the new token wasn't saved. Add SECRETS_PAT or paste a new IG_ACCESS_TOKEN within 60 days.`);
  process.exit(0);
}
execFileSync('gh', ['secret', 'set', 'IG_ACCESS_TOKEN', '--repo', process.env.GITHUB_REPOSITORY], {
  input: access_token, env: { ...process.env, GH_TOKEN: process.env.SECRETS_PAT }, stdio: ['pipe', 'inherit', 'inherit'],
});
console.log(`::notice title=Instagram token::Refreshed and saved; valid ${days} more days.`);
