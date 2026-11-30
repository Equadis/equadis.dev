export interface Env {
  ASSETS: {fetch(request: Request): Promise<Response>};
}

const APEX = 'equadis.dev';
const RAW_DOCS = 'https://raw.githubusercontent.com/Equadis/OctoBot/main/docs/';

/** Pure routing decision, unit-tested: returns the redirect target for a request URL, or null to serve it. */
export function redirectFor(input: string): string | null {
  const url = new URL(input);
  if (url.hostname === 'www.' + APEX) return `https://${APEX}${url.pathname}${url.search}`;
  return null;
}

/**
 * OctoBot's CI commits fresh measurements to the OctoBot repo every few minutes. Redeploying this site for each one
 * would be wasteful, so those files (and only those) are read from the repo at request time, cached briefly at the
 * edge, and fall back to the copy bundled with the last deploy.
 */
export function liveDataPath(pathname: string): string | null {
  const m = pathname.match(/^\/octobot\/(live\.json|online-history\.json|status\/(?:latest|history)\.json|history\/[A-Za-z0-9._-]+\.json)$/);
  return m ? m[1] : null;
}

async function liveData(request: Request, path: string): Promise<Response | null> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return null;
  try {
    const upstream = await fetch(RAW_DOCS + path, {cf: {cacheTtl: 60, cacheEverything: true}} as RequestInit);
    if (!upstream.ok) return null;
    return new Response(request.method === 'HEAD' ? null : upstream.body, {
      status: 200,
      headers: {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=30', 'X-Data-Source': 'octobot-repo'}
    });
  } catch {
    return null;
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const target = redirectFor(request.url);
    if (target) return Response.redirect(target, 301);
    const live = liveDataPath(url.pathname);
    const response = (live && (await liveData(request, live))) || (await env.ASSETS.fetch(request));
    const headers = new Headers(response.headers);
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    return new Response(response.body, {status: response.status, statusText: response.statusText, headers});
  }
};
