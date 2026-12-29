import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';

const SAMPLE_CONTENT_TYPES = [
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/webm',
];

test('express.raw({ type: () => true }) parses raw binary bodies with unquoted codec commas', async (t) => {
  const app = express();
  app.post('/upload', express.raw({ type: () => true, limit: '500mb' }), (req, res) => {
    const isBuf = Buffer.isBuffer(req.body);
    res.json({
      isBuffer: isBuf,
      length: isBuf ? req.body.length : 0,
      hex: isBuf ? req.body.toString('hex') : '',
    });
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const { port } = server.address();
  const payload = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x01, 0x02, 0x03, 0x04]);

  for (const ct of SAMPLE_CONTENT_TYPES) {
    const res = await fetch(`http://127.0.0.1:${port}/upload`, {
      method: 'POST',
      headers: { 'Content-Type': ct },
      body: payload,
    });
    assert.equal(res.status, 200, `expected 200 for ${ct}`);
    const body = await res.json();
    assert.equal(body.isBuffer, true, `expected Buffer for ${ct}`);
    assert.equal(body.length, payload.length, `expected matching length for ${ct}`);
    assert.equal(body.hex, payload.toString('hex'), `expected matching bytes for ${ct}`);
  }
});
