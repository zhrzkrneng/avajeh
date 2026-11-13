import http from 'node:http';
import { AddressInfo } from 'node:net';

/** شبیه‌ساز حداقلی S3 (path-style) برای تست: PUT/GET/DELETE، فهرست و حذف گروهی. */
export async function startFakeS3(bucket: string) {
  const objects = new Map<string, { body: Buffer; type: string; auth: string }>();
  const server = http.createServer((req, res) => {
    const u = new URL(req.url!, 'http://x');
    const parts = u.pathname.split('/').filter(Boolean);
    if (parts[0] !== bucket) { res.writeHead(404).end(); return; }
    const key = decodeURIComponent(parts.slice(1).join('/'));
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks);
      if (req.method === 'PUT' && key) {
        objects.set(key, { body, type: String(req.headers['content-type'] ?? ''), auth: String(req.headers.authorization ?? '') });
        res.writeHead(200, { ETag: '"x"' }).end(); return;
      }
      if (req.method === 'GET' && key) {
        const o = objects.get(key);
        if (!o) { res.writeHead(404).end(); return; }
        res.writeHead(200, { 'Content-Type': o.type, 'Access-Control-Allow-Origin': '*' }).end(o.body); return;
      }
      if (req.method === 'DELETE' && key) { objects.delete(key); res.writeHead(204).end(); return; }
      if (req.method === 'GET' && u.searchParams.get('list-type') === '2') {
        const prefix = u.searchParams.get('prefix') ?? '';
        const keys = [...objects.keys()].filter((k) => k.startsWith(prefix));
        res.writeHead(200, { 'Content-Type': 'application/xml' }).end(`<?xml version="1.0" encoding="UTF-8"?><ListBucketResult><Name>${bucket}</Name><Prefix>${prefix}</Prefix><KeyCount>${keys.length}</KeyCount><IsTruncated>false</IsTruncated>${keys.map((k) => `<Contents><Key>${k}</Key></Contents>`).join('')}</ListBucketResult>`);
        return;
      }
      if (req.method === 'POST' && u.searchParams.has('delete')) {
        for (const m of body.toString().matchAll(/<Key>([^<]+)<\/Key>/g)) objects.delete(m[1]);
        res.writeHead(200, { 'Content-Type': 'application/xml' }).end('<?xml version="1.0" encoding="UTF-8"?><DeleteResult></DeleteResult>'); return;
      }
      res.writeHead(400).end();
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { url, objects, close: () => new Promise<void>((r) => server.close(() => r())) };
}
