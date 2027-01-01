/**
 * Zero-dependency citation badge redirector using Vercel Edge CDN caching.
 * Replaces Express + deprecated @now/node so repeated badge views hit Vercel CDN
 * instead of invoking a serverless function on every request.
 */

const FAST_404_PATHS = new Set(['/', '/robots.txt', '/favicon.ico', '/sitemap.xml']);
const SUCCESS_CACHE_CONTROL = 'public, max-age=3600, s-maxage=21600, stale-while-revalidate=86400';
const ERROR_CACHE_CONTROL = 'public, max-age=60, s-maxage=300, stale-while-revalidate=3600';

function encodeShieldsSegment(value) {
  return encodeURIComponent(String(value).replace(/-/g, '--').replace(/_/g, '__'));
}

function sendRedirect(res, location, cacheControl) {
  res.statusCode = 302;
  res.setHeader('Location', location);
  res.setHeader('Cache-Control', cacheControl);
  res.setHeader('Vercel-CDN-Cache-Control', cacheControl);
  res.end();
}

module.exports = async function handler(req, res) {
  const rawUrl = req.url || '/';
  const queryIdx = rawUrl.indexOf('?');
  const pathname = queryIdx === -1 ? rawUrl : rawUrl.slice(0, queryIdx);

  if (FAST_404_PATHS.has(pathname)) {
    sendRedirect(
      res,
      'https://img.shields.io/badge/Error-404:%20Not%20Found-red',
      ERROR_CACHE_CONTROL,
    );
    return;
  }

  try {
    const upstream = await fetch(`https://metrics-api.dimensions.ai/doi${rawUrl}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    const text = await upstream.text();
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }

    if (upstream.ok && parsed && typeof parsed.times_cited === 'number') {
      sendRedirect(
        res,
        `https://img.shields.io/badge/Citations-${parsed.times_cited}-blue`,
        SUCCESS_CACHE_CONTROL,
      );
      return;
    }

    const reason = text.trim().slice(0, 80) || `${upstream.status}`;
    sendRedirect(
      res,
      `https://img.shields.io/badge/Error-${encodeShieldsSegment(reason)}-red`,
      ERROR_CACHE_CONTROL,
    );
  } catch (error) {
    const reason = error instanceof Error ? error.message.slice(0, 80) : 'Upstream Error';
    sendRedirect(
      res,
      `https://img.shields.io/badge/Error-${encodeShieldsSegment(reason)}-red`,
      ERROR_CACHE_CONTROL,
    );
  }
};
