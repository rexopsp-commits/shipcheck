import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditUrl } from './auditor.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '..', 'public');

const SEC_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

const LLMS_TXT = `# ShipCheck

> Zero-setup pre-launch QA & GEO (AI-Search Readiness) auditor for web apps. Paste a URL to get an instant score, /llms.txt draft, and copy-paste AI Fix Prompt.

## Key Pages
- [ShipCheck Auditor](https://shipcheck-5mr3.onrender.com/)
- [Health Check](https://shipcheck-5mr3.onrender.com/health)
`;

const ROBOTS_TXT = `User-agent: *
Allow: /

User-agent: GPTBot
Allow: /

User-agent: ClaudeBot
Allow: /

User-agent: PerplexityBot
Allow: /
`;

export function createServer({ allowLocal = process.env.ALLOW_LOCAL_AUDIT === '1' } = {}) {
  return http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url || '/', 'http://localhost');

    if (req.method === 'GET' && reqUrl.pathname === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json', ...SEC_HEADERS });
      res.end(JSON.stringify({ ok: true, version: '1.1.0' }));
      return;
    }

    if (req.method === 'GET' && reqUrl.pathname === '/llms.txt') {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', ...SEC_HEADERS });
      res.end(LLMS_TXT);
      return;
    }

    if (req.method === 'GET' && reqUrl.pathname === '/robots.txt') {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', ...SEC_HEADERS });
      res.end(ROBOTS_TXT);
      return;
    }

    if (req.method === 'GET' && reqUrl.pathname === '/og.png') {
      const png = await fs.readFile(path.join(PUBLIC_DIR, 'og.png'));
      res.writeHead(200, {
        'Content-Type': 'image/png',
        'Cache-Control': 'public, max-age=86400',
        ...SEC_HEADERS,
      });
      res.end(png);
      return;
    }

    if (req.method === 'GET' && reqUrl.pathname === '/') {
      const html = await fs.readFile(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...SEC_HEADERS });
      res.end(html);
      return;
    }

    if (req.method === 'POST' && reqUrl.pathname === '/api/audit') {
      let body = '';
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 32_768) {
          res.writeHead(413, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Payload too large' }));
          return;
        }
      }
      try {
        const parsed = JSON.parse(body || '{}');
        const report = await auditUrl(String(parsed.url || '').trim(), { allowLocal });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(report));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err?.message || 'Audit failed' }));
      }
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3080);
  const server = createServer();
  server.listen(port, '0.0.0.0', () => {
    console.log(`ShipCheck running at http://localhost:${port}`);
  });
}
