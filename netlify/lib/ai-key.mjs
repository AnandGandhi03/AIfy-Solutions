// Where AI requests go, and with which key. Your own ANTHROPIC_API_KEY wins if you set one. Otherwise Netlify's AI
// Gateway supplies it. Netlify sometimes starts a function without the Anthropic-named variables, while its general
// pair (NETLIFY_AI_GATEWAY_*) is always there. Both hold the same key and address, so either will do.
// Returns null when there is no key at all.
export function aiAccess(env = process.env) {
  const own = env.ANTHROPIC_API_KEY;
  const pick = own ? { key: own, base: env.ANTHROPIC_BASE_URL || "https://api.anthropic.com" }
    : env.NETLIFY_AI_GATEWAY_KEY && env.NETLIFY_AI_GATEWAY_URL ? { key: env.NETLIFY_AI_GATEWAY_KEY, base: env.NETLIFY_AI_GATEWAY_URL }
    : null;
  return pick && { key: pick.key, url: pick.base.replace(/\/+$/, "") + "/v1/messages" };
}
