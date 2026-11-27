// Which requests may use the API. The server binds to loopback, but a website open in the same browser can still
// send requests to localhost (and DNS rebinding can fake the Host). So only this machine's own origin is accepted.
export function makeGuard(port) {
  const local = new Set([`localhost:${port}`, `127.0.0.1:${port}`, `[::1]:${port}`]);
  const hostOf = (origin) => { try { return new URL(origin).host; } catch { return ''; } };
  /** @param {{ headers: Record<string, string | string[] | undefined> }} req */
  return (req) => local.has(String(req.headers.host ?? '')) && (!req.headers.origin || local.has(hostOf(String(req.headers.origin))));
}
