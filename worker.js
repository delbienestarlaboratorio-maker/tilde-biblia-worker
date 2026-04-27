/**
 * Cloudflare Worker — Bibliche.com Traffic Router
 * Routes all requests through bibliche.com with no subdomain leakage.
 * Data repos are served transparently behind a single domain.
 */

const BIBLES_ORIGIN   = 'https://tilde-biblia-data-bibles.pages.dev';
const STUDIES_ORIGIN  = 'https://tilde-biblia-data-studies-primary.pages.dev';
const GLOBAL_ORIGIN   = 'https://tilde-biblia-data-studies-global.pages.dev';
const APP_ORIGIN      = 'https://tilde-biblia.pages.dev';

// Languages served by studies-primary repo
const PRIMARY_LANGS = new Set(['es', 'en', 'de', 'fr', 'pt', 'it', 'ru', 'zh', 'ja', 'ko']);

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;

    // ── Bible JSON data ──────────────────────────────────────────────────────
    // e.g. /data/bibles/es/rv1960.json  → tilde-biblia-data-bibles.pages.dev/es/rv1960.json
    if (path.startsWith('/data/bibles/')) {
      const upstream = BIBLES_ORIGIN + path.replace('/data/bibles/', '/');
      return fetchUpstream(upstream, request);
    }

    // ── Study JSON data ───────────────────────────────────────────────────────
    // e.g. /data/studies/genesis/1.json → studies-primary (es)
    //      /data/studies-en/genesis/1.json → studies-primary (en)
    //      /data/studies-ar/genesis/1.json → studies-global  (ar)
    if (path.startsWith('/data/studies')) {
      // Extract language code, e.g. "studies-ar" → "ar", "studies" → "es"  
      const match = path.match(/^\/data\/studies(?:-([a-z]{2,3}))?\/(.+)$/);
      if (match) {
        const lang = match[1] || 'es';
        const rest = match[2];
        const folder = lang === 'es' ? 'studies' : `studies-${lang}`;
        const usePrimary = PRIMARY_LANGS.has(lang);
        const origin = usePrimary ? STUDIES_ORIGIN : GLOBAL_ORIGIN;
        return fetchUpstream(`${origin}/${folder}/${rest}`, request);
      }
    }

    // ── Everything else → Next.js App ─────────────────────────────────────────
    return fetchUpstream(APP_ORIGIN + path + url.search, request);
  }
};

async function fetchUpstream(upstream, request) {
  const init = {
    method: request.method,
    headers: new Headers(request.headers),
    redirect: 'follow',
  };
  // Rewrite Host header so upstream doesn't reject the request
  init.headers.set('Host', new URL(upstream).hostname);
  const res = await fetch(upstream, init);

  // Pass CORS header so fetch() from Next.js works on same domain
  const response = new Response(res.body, res);
  response.headers.set('Access-Control-Allow-Origin', '*');
  response.headers.set('Cache-Control', 'public, max-age=86400, stale-while-revalidate=3600');
  return response;
}
