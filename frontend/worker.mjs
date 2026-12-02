const ASSET_EXTENSION_RE = /\.[a-z0-9]{1,8}$/i;

/**
 * Cloudflare Worker entrypoint ensuring SPA client routes (e.g. /events, /hub, /login)
 * always fall back to index.html across production, dev, and preview deployments even
 * when edge `not_found_handling` is bypassed or omitted.
 */
export default {
  async fetch(request, env) {
    if (!env?.ASSETS) {
      return new Response('Static assets binding is not configured.', { status: 500 });
    }

    const response = await env.ASSETS.fetch(request);
    if (response.status !== 404) {
      return response;
    }

    const method = request.method.toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') {
      return response;
    }

    const url = new URL(request.url);
    if (ASSET_EXTENSION_RE.test(url.pathname)) {
      return response;
    }

    return env.ASSETS.fetch(
      new Request(new URL('/', url.origin), {
        method: request.method,
        headers: request.headers,
      }),
    );
  },
};
