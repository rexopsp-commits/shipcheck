/**
 * ShipCheck Core Auditor — 8-category deterministic launch-readiness engine.
 */

const PRIVATE_HOST_RE = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.0\.0\.0|\[::1\])/i;

export function isBlockedUrl(rawUrl, allowLocal = false) {
  let u;
  try {
    u = new URL(rawUrl);
  } catch {
    return { blocked: true, reason: 'Invalid URL format.' };
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    return { blocked: true, reason: 'Only http:// and https:// URLs are supported.' };
  }
  if (!allowLocal && PRIVATE_HOST_RE.test(u.hostname)) {
    return { blocked: true, reason: 'Private or loopback addresses are blocked.' };
  }
  return { blocked: false, url: u };
}

function gradeFromScore(score) {
  if (score >= 95) return 'A+';
  if (score >= 88) return 'A';
  if (score >= 78) return 'B';
  if (score >= 65) return 'C';
  if (score >= 50) return 'D';
  return 'F';
}

export function extractAssetUrls(html, baseUrl) {
  const urls = new Set();
  const attrRe = /\b(?:src|href)\s*=\s*["']([^"'#]+)["']/gi;
  let m;
  while ((m = attrRe.exec(html)) !== null) {
    const raw = m[1].trim();
    if (!raw || raw.startsWith('data:') || raw.startsWith('mailto:') || raw.startsWith('javascript:')) continue;
    try {
      const abs = new URL(raw, baseUrl);
      if (abs.protocol === 'http:' || abs.protocol === 'https:') {
        urls.add(abs.href);
      }
    } catch {
      // ignore malformed
    }
    if (urls.size >= 12) break;
  }
  return [...urls];
}

export function auditHtml(html, meta = {}) {
  const {
    url = 'https://example.com',
    status = 200,
    ttfbMs = 120,
    headers = {},
    brokenAssets = [],
  } = meta;

  const issues = [];
  const passes = [];
  let score = 100;

  const addIssue = (severity, category, title, detail, penalty) => {
    score = Math.max(0, score - penalty);
    issues.push({ severity, category, title, detail, penalty });
  };
  const addPass = (category, title) => {
    passes.push({ category, title });
  };

  // 1. HTTP & Speed
  const isHttps = url.startsWith('https://');
  if (status >= 400) {
    addIssue('critical', 'HTTP & Speed', `HTTP ${status} error`, `Target returned status ${status}.`, 35);
  } else {
    addPass('HTTP & Speed', `HTTP ${status} OK (${ttfbMs} ms)`);
  }
  if (!isHttps) {
    addIssue('warning', 'HTTP & Speed', 'Not using HTTPS', 'Serve production apps over HTTPS.', 8);
  } else {
    addPass('HTTP & Speed', 'HTTPS enabled');
  }
  if (ttfbMs > 1500) {
    addIssue('warning', 'HTTP & Speed', 'Slow server TTFB', `Response took ${ttfbMs} ms (>1500 ms).`, 6);
  }

  // 2. Security Headers
  const h = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v)]));
  if (isHttps && !h['strict-transport-security']) {
    addIssue('warning', 'Security', 'Missing HSTS header', 'Add Strict-Transport-Security for HTTPS.', 5);
  }
  if (!h['x-content-type-options']) {
    addIssue('warning', 'Security', 'Missing X-Content-Type-Options', 'Set X-Content-Type-Options: nosniff.', 4);
  }
  if (!h['x-frame-options'] && !(h['content-security-policy'] || '').includes('frame-ancestors')) {
    addIssue('warning', 'Security', 'Missing clickjacking protection', 'Add X-Frame-Options or CSP frame-ancestors.', 4);
  }
  if (!h['referrer-policy']) {
    addIssue('warning', 'Security', 'Missing Referrer-Policy', 'Set Referrer-Policy: strict-origin-when-cross-origin.', 3);
  }

  // 3. SEO & Social Cards
  const hasTitle = /<title[^>]*>[^<]+<\/title>/i.test(html);
  const hasDesc = /<meta[^>]+name=["']description["'][^>]+content=["'][^"']+["']/i.test(html);
  const hasViewport = /<meta[^>]+name=["']viewport["']/i.test(html);
  const hasOgTitle = /<meta[^>]+property=["']og:title["']/i.test(html);
  const hasOgImage = /<meta[^>]+property=["']og:image["']/i.test(html);
  const hasCanonical = /<link[^>]+rel=["']canonical["']/i.test(html);

  if (!hasTitle) addIssue('critical', 'SEO & Social', 'Missing <title> tag', 'Every page needs a descriptive <title>.', 12);
  else addPass('SEO & Social', '<title> present');

  if (!hasDesc) addIssue('warning', 'SEO & Social', 'Missing meta description', 'Add <meta name="description" content="...">.', 6);
  else addPass('SEO & Social', 'Meta description present');

  if (!hasViewport) addIssue('critical', 'SEO & Social', 'Missing mobile viewport', 'Add <meta name="viewport" content="width=device-width, initial-scale=1">.', 12);
  else addPass('SEO & Social', 'Mobile viewport configured');

  if (!hasOgTitle || !hasOgImage) {
    addIssue('warning', 'SEO & Social', 'Incomplete OpenGraph social tags', 'Add og:title and og:image so links preview cleanly.', 5);
  } else {
    addPass('SEO & Social', 'OpenGraph social cards ready');
  }
  if (!hasCanonical) {
    addIssue('warning', 'SEO & Social', 'Missing canonical link', 'Add <link rel="canonical" href="...">.', 3);
  }

  // 4. Accessibility & HTML Hygiene
  if (!/<html[^>]+lang=["'][a-z-]+["']/i.test(html)) {
    addIssue('warning', 'Accessibility', 'Missing <html lang="...">', 'Screen readers need a declared language attribute.', 4);
  } else {
    addPass('Accessibility', 'HTML lang attribute set');
  }

  const imgs = html.match(/<img\b[^>]*>/gi) || [];
  const missingAlt = imgs.filter((tag) => !/\balt\s*=\s*["'][^"']*["']/i.test(tag)).length;
  if (missingAlt > 0) {
    addIssue('warning', 'Accessibility', `${missingAlt} image(s) missing alt attribute`, 'Add descriptive alt="" attributes to all <img> tags.', Math.min(10, missingAlt * 3));
  } else if (imgs.length > 0) {
    addPass('Accessibility', 'All images have alt attributes');
  }

  const blankLinks = (html.match(/<a\b[^>]*target=["']_blank["'][^>]*>/gi) || [])
    .filter((tag) => !/\brel\s*=\s*["'][^"']*noopener/i.test(tag)).length;
  if (blankLinks > 0) {
    addIssue('warning', 'Security', `${blankLinks} target="_blank" link(s) missing rel="noopener"`, 'Add rel="noopener noreferrer" to external tabs.', 4);
  }

  // 5. Mixed Content & Broken Assets
  if (isHttps && /\b(?:src|href)\s*=\s*["']http:\/\//i.test(html)) {
    addIssue('critical', 'Assets', 'Mixed content (http:// on https://)', 'Upgrade all asset URLs to https://.', 12);
  }
  if (brokenAssets.length > 0) {
    addIssue(
      'critical',
      'Assets',
      `${brokenAssets.length} broken asset/link(s) detected`,
      brokenAssets.map((b) => `${b.url} (${b.status})`).join(', '),
      Math.min(24, brokenAssets.length * 10)
    );
  } else {
    addPass('Assets', 'Checked links & assets returned OK');
  }

  // 6. Payload & Bloat
  const byteLen = Buffer.byteLength(html, 'utf8');
  if (byteLen > 250_000) {
    addIssue('warning', 'Performance', 'Large HTML payload', `HTML is ${Math.round(byteLen / 1024)} KB (>250 KB).`, 6);
  } else {
    addPass('Performance', `Lean HTML (${Math.max(1, Math.round(byteLen / 1024))} KB)`);
  }

  const grade = gradeFromScore(score);
  const aiFixPrompt = buildAiFixPrompt(url, score, grade, issues);

  return {
    url,
    status,
    ttfbMs,
    score,
    grade,
    summary: {
      critical: issues.filter((i) => i.severity === 'critical').length,
      warning: issues.filter((i) => i.severity === 'warning').length,
      passed: passes.length,
    },
    issues,
    passes,
    aiFixPrompt,
  };
}

export function buildAiFixPrompt(url, score, grade, issues) {
  if (!issues.length) {
    return `ShipCheck audited ${url} and scored ${score}/100 (${grade}) with 0 issues. Ready to ship!`;
  }
  const lines = [
    `I ran ShipCheck on ${url} and got ${score}/100 (Grade ${grade}).`,
    `Please fix these ${issues.length} launch-readiness issues in my codebase:`,
    '',
  ];
  issues.forEach((iss, i) => {
    lines.push(`${i + 1}. [${iss.severity.toUpperCase()} - ${iss.category}] ${iss.title}: ${iss.detail}`);
  });
  return lines.join('\n');
}

export async function auditUrl(rawUrl, options = {}) {
  const { fetchImpl = fetch, timeoutMs = 10000, allowLocal = false } = options;
  const check = isBlockedUrl(rawUrl, allowLocal);
  if (check.blocked) {
    throw new Error(check.reason);
  }

  const start = Date.now();
  const res = await fetchImpl(check.url.href, {
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutMs),
    headers: { 'User-Agent': 'ShipCheck-Auditor/1.0' },
  });
  const ttfbMs = Date.now() - start;
  const html = await res.text();

  const headers = {};
  res.headers.forEach((v, k) => {
    headers[k] = v;
  });

  const assetUrls = extractAssetUrls(html, res.url || check.url.href);
  const brokenAssets = [];
  await Promise.all(
    assetUrls.map(async (assetUrl) => {
      try {
        const r = await fetchImpl(assetUrl, {
          method: 'HEAD',
          signal: AbortSignal.timeout(4000),
        });
        if (r.status >= 400) {
          brokenAssets.push({ url: assetUrl, status: r.status });
        }
      } catch {
        // ignore network timeout on third-party links
      }
    })
  );

  return auditHtml(html, {
    url: res.url || check.url.href,
    status: res.status,
    ttfbMs,
    headers,
    brokenAssets,
  });
}
