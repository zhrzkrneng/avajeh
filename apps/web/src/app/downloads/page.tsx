'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { formatSize } from '@avajeh/shared';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { DownloadRecord, listDownloads, offlineSource, removeDownload, renewLicense } from '@/lib/offline';
import { Player } from '@/components/player/Player';

interface Device { id: string; label: string | null; lastSeenAt: string }
const faDate = (d: string) => new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium' }).format(new Date(d));

/** این صفحه بدون اینترنت هم باز می‌شود و فهرست دانلودها را از حافظه‌ی مرورگر می‌خواند. */
export default function DownloadsPage() {
  const { me } = useAuth();
  const [items, setItems] = useState<DownloadRecord[] | null>(null);
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [playing, setPlaying] = useState<{ rec: DownloadRecord; url: string; revoke: () => void } | null>(null);
  useEffect(() => () => playing?.revoke(), [playing]);
  async function play(r: DownloadRecord) {
    setMsg(null);
    try { const s = await offlineSource(r); setPlaying({ rec: r, ...s }); window.scrollTo({ top: 0, behavior: 'smooth' }); }
    catch (e) { setMsg(e instanceof Error ? e.message : 'پخش ممکن نشد'); }
  }
  const load = () => listDownloads().then(setItems).catch(() => setItems([]));
  useEffect(() => { load(); }, []);
  useEffect(() => { if (me) api<Device[]>('/me/devices').then(setDevices).catch(() => setDevices(null)); }, [me]);

  async function renew(r: DownloadRecord) {
    setMsg(null);
    try { await renewLicense(r); setMsg('مجوز آفلاین تمدید شد'); load(); } catch (e) { setMsg(e instanceof ApiError ? e.message : 'تمدید ناموفق بود'); }
  }
  async function del(r: DownloadRecord) { if (confirm('این دانلود از این دستگاه پاک شود؟')) { await removeDownload(r); load(); } }
  async function delDevice(d: Device) {
    if (!confirm('این دستگاه از فهرست حذف شود؟ دانلودهای آن پس از انقضای مجوز دیگر تمدید نمی‌شوند.')) return;
    await api(`/me/devices/${d.id}`, { method: 'DELETE' }); setDevices((x) => x?.filter((y) => y.id !== d.id) ?? null);
  }

  return (
    <div className="container page">
      <h1 className="section-title">دانلودها و دستگاه‌ها</h1>
      <p className="muted">فایل‌ها رمزگذاری‌شده در همین مرورگر نگهداری می‌شوند و فقط با پخش‌کننده‌ی آواژه باز می‌شوند.</p>
      {msg && <div className="alert alert-info" role="status">{msg}</div>}
      {playing && <Player key={playing.url} src={playing.url} type={playing.rec.type} title={playing.rec.title} subtitle="پخش از نسخه‌ی دانلودشده" watermark={playing.rec.watermark} />}
      <section className="card stack">
        <h2 className="h-sub">دانلودهای این دستگاه</h2>
        {items === null ? <p className="muted">در حال بارگذاری…</p> : items.length === 0 ? <p className="muted">چیزی دانلود نکرده‌اید. از «کتابخانه من» دانلود کنید.</p> : items.map((r) => {
          const expired = new Date(r.licenseExpiresAt).getTime() < Date.now();
          return (
            <div key={`${r.bookId}:${r.type}`} className="row between list-row">
              <span className="grow-text"><strong>{r.title}</strong><span className="muted small">{r.type === 'audio' ? 'صوت' : 'ویدیو'} · {formatSize(r.bytes)} · {expired ? 'مجوز منقضی شده' : `مجوز تا ${faDate(r.licenseExpiresAt)}`}</span></span>
              <span className="row tight">
                {!expired && <button className="btn btn-primary btn-sm" onClick={() => play(r)}>پخش آفلاین</button>}
                {me && <button className="btn btn-ghost btn-sm" onClick={() => renew(r)}>تمدید مجوز</button>}
                <button className="btn btn-ghost btn-sm danger-text" onClick={() => del(r)}>حذف</button>
              </span>
            </div>
          );
        })}
      </section>
      {devices && (
        <section className="card stack">
          <h2 className="h-sub">دستگاه‌های دارای دانلود</h2>
          <p className="muted small">حداکثر ۳ دستگاه می‌توانند دانلود کنند.</p>
          {devices.length === 0 ? <p className="muted">هنوز دستگاهی ثبت نشده است.</p> : devices.map((d) => (
            <div key={d.id} className="row between list-row">
              <span>{d.label ?? 'دستگاه'} <span className="muted small">· آخرین استفاده {faDate(d.lastSeenAt)}</span></span>
              <button className="btn btn-ghost btn-sm danger-text" onClick={() => delDevice(d)}>حذف</button>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
