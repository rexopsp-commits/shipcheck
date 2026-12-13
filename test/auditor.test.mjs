import test from 'node:test';
import assert from 'node:assert/strict';
import { auditHtml, auditUrl, isBlockedUrl } from '../src/auditor.js';

const CLEAN_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Clean App</title>
  <meta name="description" content="A clean production web app." />
  <meta property="og:title" content="Clean App" />
  <meta property="og:image" content="https://example.com/og.png" />
  <link rel="canonical" href="https://example.com/" />
  <script type="application/ld+json">{"@context":"https://schema.org","@type":"SoftwareApplication","name":"Clean App"}</script>
</head>
<body>
  <img src="https://example.com/logo.png" alt="Logo" />
  <a href="https://example.com/docs" target="_blank" rel="noopener noreferrer">Docs</a>
</body>
</html>`;

const SECURE_HEADERS = {
  'strict-transport-security': 'max-age=31536000',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
};

test('auditHtml scores 100 (A+) for clean production HTML with GEO readiness', () => {
  const res = auditHtml(CLEAN_HTML, {
    url: 'https://example.com/',
    status: 200,
    ttfbMs: 90,
    headers: SECURE_HEADERS,
    llmsTxt: { found: true, size: 120 },
    robotsTxt: 'User-agent: *\nAllow: /\n',
  });
  assert.equal(res.score, 100);
  assert.equal(res.grade, 'A+');
  assert.equal(res.issues.length, 0);
  assert.equal(res.geo.score, 100);
  assert.equal(res.geo.llmsTxtFound, true);
  assert.deepEqual(res.geo.jsonLdTypes, ['SoftwareApplication']);
});

test('auditHtml catches missing SEO, alt, mixed content, and broken assets', () => {
  const brokenHtml = `<html><body><img src="http://cdn.example.com/a.png"><a href="https://x.com" target="_blank">X</a></body></html>`;
  const res = auditHtml(brokenHtml, {
    url: 'https://example.com/',
    status: 200,
    ttfbMs: 200,
    headers: {},
    brokenAssets: [{ url: 'https://example.com/missing.js', status: 404 }],
  });
  assert.ok(res.score < 50, `Expected low score, got ${res.score}`);
  assert.ok(res.summary.critical >= 3);
  assert.ok(res.aiFixPrompt.includes('Please fix these'));
});

test('isBlockedUrl blocks localhost by default and allows when allowLocal=true', () => {
  assert.equal(isBlockedUrl('http://127.0.0.1:3000', false).blocked, true);
  assert.equal(isBlockedUrl('http://127.0.0.1:3000', true).blocked, false);
  assert.equal(isBlockedUrl('ftp://example.com', false).blocked, true);
});

test('auditHtml flags missing /llms.txt, blocked AI bots, invalid JSON-LD, and appends llmsTxtDraft', () => {
  const html = `<!doctype html><html lang="en"><head><title>My SaaS</title><meta name="description" content="Great app"><script type="application/ld+json">{bad json}</script></head><body><a href="/pricing">Pricing</a></body></html>`;
  const res = auditHtml(html, {
    url: 'https://mysaas.dev/',
    status: 200,
    ttfbMs: 100,
    headers: SECURE_HEADERS,
    llmsTxt: { found: false, size: 0 },
    robotsTxt: 'User-agent: GPTBot\nDisallow: /\n\nUser-agent: ClaudeBot\nDisallow: /\n',
  });
  assert.equal(res.geo.score, 0);
  assert.deepEqual(res.geo.blockedAiBots, ['GPTBot', 'ClaudeBot']);
  assert.equal(res.geo.jsonLdInvalid, 1);
  assert.ok(res.geo.llmsTxtDraft.includes('# My SaaS'));
  assert.ok(res.aiFixPrompt.includes('Suggested /llms.txt'));
});

test('auditUrl ignores SPA text/html fallback on /llms.txt', async () => {
  const fakeFetch = async (u) => {
    if (u.endsWith('/llms.txt')) {
      return new Response('<html><body>SPA</body></html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      });
    }
    if (u.endsWith('/robots.txt')) {
      return new Response('Not Found', { status: 404 });
    }
    return new Response('<!doctype html><html lang="en"><head><title>SPA</title></head><body></body></html>', {
      status: 200,
      headers: { 'content-type': 'text/html' },
    });
  };
  const res = await auditUrl('https://spa.example.com/', { fetchImpl: fakeFetch });
  assert.equal(res.geo.llmsTxtFound, false);
});
