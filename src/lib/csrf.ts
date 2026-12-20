const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Same-origin CSRF guard for mutating requests.
 * Handles Chromium/WebKit sending `Origin: null` under `Referrer-Policy: no-referrer`
 * by requiring `Sec-Fetch-Site: same-origin` (or `none`) and still rejecting `cross-site`
 * or bare `Origin: null` without a trusted `Sec-Fetch-Site` header.
 */
export function isSameOriginMutation(request: Request, url: URL): boolean {
  if (SAFE_METHODS.has(request.method.toUpperCase())) return true;
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') return false;
  const origin = request.headers.get('origin');
  if (origin && origin !== 'null') return origin === url.origin;
  if (site) return site === 'same-origin' || site === 'none';
  const referer = request.headers.get('referer');
  if (referer) {
    try {
      return new URL(referer).origin === url.origin;
    } catch {
      return false;
    }
  }
  return false;
}
