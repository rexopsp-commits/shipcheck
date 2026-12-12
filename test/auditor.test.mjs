import test from 'node:test';
import assert from 'node:assert/strict';
import { auditHtml, isBlockedUrl } from '../src/auditor.js';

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

test('auditHtml scores 100 (A+) for clean production HTML', () => {
  const res = auditHtml(CLEAN_HTML, {
    url: 'https://example.com/',
    status: 200,
    ttfbMs: 90,
    headers: SECURE_HEADERS,
  });
  assert.equal(res.score, 100);
  assert.equal(res.grade, 'A+');
  assert.equal(res.issues.length, 0);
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
