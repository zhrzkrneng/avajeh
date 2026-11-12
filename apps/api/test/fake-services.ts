import http from 'node:http';
import { AddressInfo } from 'node:net';

const listen = async (server: http.Server) => { await new Promise<void>((r) => server.listen(0, '127.0.0.1', r)); return `http://127.0.0.1:${(server.address() as AddressInfo).port}`; };
const readJson = (req: http.IncomingMessage) => new Promise<Record<string, unknown>>((r) => { const c: Buffer[] = []; req.on('data', (x) => c.push(x)); req.on('end', () => { try { r(JSON.parse(Buffer.concat(c).toString() || '{}')); } catch { r({}); } }); });

/** شبیه‌ساز زرین‌پال نسخه‌ی ۴: request.json و verify.json، با ثبت درخواست‌ها. */
export async function startFakeZarinpal(merchant: string) {
  const calls: { path: string; body: Record<string, unknown> }[] = [];
  const payments = new Map<string, { amount: number; verified: boolean }>();
  let mode: 'ok' | 'down' = 'ok';
  const server = http.createServer(async (req, res) => {
    const body = await readJson(req);
    calls.push({ path: req.url!, body });
    const send = (o: unknown) => res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(o));
    if (mode === 'down') { res.writeHead(502).end(); return; }
    if (body.merchant_id !== merchant) return send({ data: [], errors: { code: -10, message: 'Terminal is not valid' } });
    if (req.url === '/pg/v4/payment/request.json') {
      const authority = `A0000000000000000000000000${String(payments.size + 1).padStart(10, '0')}`;
      payments.set(authority, { amount: Number(body.amount), verified: false });
      return send({ data: { code: 100, message: 'Success', authority, fee_type: 'Merchant', fee: 0 }, errors: [] });
    }
    if (req.url === '/pg/v4/payment/verify.json') {
      const p = payments.get(String(body.authority));
      if (!p) return send({ data: [], errors: { code: -54, message: 'Invalid authority' } });
      if (p.amount !== Number(body.amount)) return send({ data: [], errors: { code: -50, message: 'Amount mismatch' } });
      const code = p.verified ? 101 : 100; p.verified = true;
      return send({ data: { code, message: 'Verified', card_pan: '502229******5995', ref_id: 201 }, errors: [] });
    }
    res.writeHead(404).end();
  });
  const url = await listen(server);
  return { url, calls, setMode: (m: 'ok' | 'down') => { mode = m; }, close: () => new Promise<void>((r) => server.close(() => r())) };
}

/** شبیه‌ساز کاوه‌نگار: verify/lookup.json */
export async function startFakeKavenegar(apiKey: string) {
  const sent: { receptor: string; token: string; template: string }[] = [];
  let fail = false;
  const server = http.createServer((req, res) => {
    const u = new URL(req.url!, 'http://x');
    const send = (status: number, message: string) => res.writeHead(status === 200 ? 200 : 400, { 'Content-Type': 'application/json' }).end(JSON.stringify({ return: { status, message }, entries: [] }));
    if (u.pathname !== `/v1/${apiKey}/verify/lookup.json`) return send(401, 'invalid apikey');
    if (fail) return send(418, 'credit not enough');
    sent.push({ receptor: u.searchParams.get('receptor')!, token: u.searchParams.get('token')!, template: u.searchParams.get('template')! });
    send(200, 'تایید شد');
  });
  const url = await listen(server);
  return { url, sent, setFail: (f: boolean) => { fail = f; }, close: () => new Promise<void>((r) => server.close(() => r())) };
}

export interface FakePurchase { sku: string; token: string; payload: string; state?: number }

/**
 * شبیه‌ساز API اعتبارسنجی بازار و مایکت. هر خرید ثبت‌شده (sku + token) با developerPayload پاسخ داده می‌شود.
 * بازار: GET /devapi/v2/api/validate/<pkg>/inapp/<sku>/purchases/<token>/ با هدر توکن
 * مایکت: GET /api/applications/<pkg>/purchases/products/<sku>/tokens/<token> با هدر X-Access-Token
 */
export async function startFakeStores(o: { pkg: string; bazaarToken: string; bazaarHeader: string; myketToken: string }) {
  const bazaar = new Map<string, FakePurchase>(); const myket = new Map<string, FakePurchase>();
  const calls: string[] = [];
  let down = false;
  const server = http.createServer((req, res) => {
    calls.push(req.url!);
    const send = (s: number, b: unknown) => res.writeHead(s, { 'Content-Type': 'application/json' }).end(JSON.stringify(b));
    if (down) return send(503, {});
    let m = req.url!.match(/^\/devapi\/v2\/api\/validate\/([^/]+)\/inapp\/([^/]+)\/purchases\/([^/]+)\/$/);
    if (m) {
      if (req.headers[o.bazaarHeader.toLowerCase()] !== o.bazaarToken) return send(401, { error: 'unauthorized', error_description: 'bad token' });
      const p = bazaar.get(`${m[2]}|${decodeURIComponent(m[3])}`);
      if (m[1] !== o.pkg || !p) return send(404, { error: 'not_found', error_description: 'The requested purchase is not found!' });
      return send(200, { consumptionState: 1, purchaseState: p.state ?? 0, kind: 'androidpublisher#inappPurchase', developerPayload: p.payload, purchaseTime: Date.now() });
    }
    m = req.url!.match(/^\/api\/applications\/([^/]+)\/purchases\/products\/([^/]+)\/tokens\/([^/]+)$/);
    if (m) {
      if (req.headers['x-access-token'] !== o.myketToken) return send(401, {});
      const p = myket.get(`${m[2]}|${decodeURIComponent(m[3])}`);
      if (m[1] !== o.pkg || !p) return send(404, { code: 404 });
      return send(200, { consumptionState: 1, purchaseState: p.state ?? 0, kind: 'androidpublisher#productPurchase', developerPayload: p.payload, purchaseTime: Date.now() });
    }
    send(404, {});
  });
  const url = await listen(server);
  return {
    url, calls,
    buy: (store: 'bazaar' | 'myket', p: FakePurchase) => (store === 'bazaar' ? bazaar : myket).set(`${p.sku}|${p.token}`, p),
    setDown: (d: boolean) => { down = d; },
    close: () => new Promise<void>((r) => server.close(() => r())),
  };
}
