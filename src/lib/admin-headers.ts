const ADMIN_HEADERS: Readonly<Record<string, string>> = {
  // Authenticated pages and API replies must never sit in a shared cache or the browser's back/forward cache.
  'Cache-Control': 'private, no-store',
  'X-Robots-Tag': 'noindex, nofollow',
};

/** True for the back-office pages (/admin, /admin/...) and their API (/api/admin/...). */
export function isAdminPath(pathname: string): boolean {
  return pathname === '/admin' || pathname.startsWith('/admin/') || pathname.startsWith('/api/admin');
}

/**
 * Adds the admin cache and indexing headers. The response is updated in place whenever possible, because Astro
 * attaches cookies to the response object; a copy is only made for responses whose headers are read-only.
 */
export function withAdminHeaders(response: Response): Response {
  try {
    for (const [name, value] of Object.entries(ADMIN_HEADERS)) response.headers.set(name, value);
    return response;
  } catch {
    const headers = new Headers(response.headers);
    for (const [name, value] of Object.entries(ADMIN_HEADERS)) headers.set(name, value);
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  }
}
