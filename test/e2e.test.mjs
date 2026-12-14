import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createServer } from '../src/server.js';

test('E2E: ShipCheck audits live local fixture pages including 404 asset detection', async () => {
  const fixture = http.createServer((req, res) => {
    if (req.url === '/robots.txt') {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('User-agent: GPTBot\nDisallow: /\n');
      return;
    }
    if (req.url === '/broken') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<html><body><img src="/missing.png"></body></html>');
      return;
    }
    res.writeHead(404);
    res.end('Not Found');
  });

  await new Promise((r) => fixture.listen(0, '127.0.0.1', r));
  const fixPort = fixture.address().port;

  const app = createServer({ allowLocal: true });
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  const appPort = app.address().port;

  try {
    const health = await fetch(`http://127.0.0.1:${appPort}/health`).then((r) => r.json());
    assert.equal(health.ok, true);
    assert.equal(health.version, '1.1.0');

    const llmsRes = await fetch(`http://127.0.0.1:${appPort}/llms.txt`);
    assert.equal(llmsRes.status, 200);
    assert.ok((await llmsRes.text()).includes('# ShipCheck'));

    const ogRes = await fetch(`http://127.0.0.1:${appPort}/og.png`);
    assert.equal(ogRes.status, 200);
    assert.ok((ogRes.headers.get('content-type') || '').includes('image/png'));
    const ogBuf = Buffer.from(await ogRes.arrayBuffer());
    assert.ok(ogBuf.length > 1000);
    assert.deepEqual([...ogBuf.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47]);

    const auditRes = await fetch(`http://127.0.0.1:${appPort}/api/audit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: `http://127.0.0.1:${fixPort}/broken` }),
    });
    assert.equal(auditRes.status, 200);
    const data = await auditRes.json();
    assert.ok(data.score < 60);
    assert.ok(data.issues.some((i) => i.title.includes('broken asset')));
    assert.deepEqual(data.geo.blockedAiBots, ['GPTBot']);
    assert.ok(data.aiFixPrompt.includes('missing.png'));
  } finally {
    fixture.close();
    app.close();
  }
});
