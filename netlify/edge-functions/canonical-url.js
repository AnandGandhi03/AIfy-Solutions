// One URL per page: 301 the other forms to the form used in canonical tags and the sitemap.
//   Pages:      /about          (not /about/ or /about.html)
//   Blog:       /blog/what-is-geo/  and /blog/  (with the trailing slash, not /index.html)
// Done here rather than in netlify.toml because Netlify matches redirect rules with or
// without a trailing slash, so a /about/ -> /about rule would loop.

export function canonicalPath(p) {
  if (p === "/" || p === "") return null;
  if (p === "/index.html") return "/";
  if (p.endsWith("/index.html")) return p.slice(0, -"index.html".length);
  if (p.endsWith(".html")) return p.slice(0, -".html".length);
  if (p === "/blog") return "/blog/";
  if (p.startsWith("/blog/")) {
    if (p.endsWith("/") || /\.[a-z0-9]+$/i.test(p)) return null;
    return p + "/";
  }
  if (p.endsWith("/")) return p.replace(/\/+$/, "") || "/";
  return null;
}

export default async (request) => {
  try {
    if (request.method !== "GET" && request.method !== "HEAD") return;
    const url = new URL(request.url);
    const target = canonicalPath(url.pathname);
    if (!target || target === url.pathname) return;
    url.pathname = target;
    return Response.redirect(url.toString(), 301);
  } catch {
    return; // never block a page because of this function
  }
};

export const config = {
  path: "/*",
  excludedPath: ["/assets/*", "/agent/*", "/api/*", "/.netlify/*", "/__forms.html"],
  onError: "bypass",
};
