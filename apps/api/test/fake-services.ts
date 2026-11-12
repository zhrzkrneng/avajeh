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
