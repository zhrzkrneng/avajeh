import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { formatSize, toPersianDigits, watermarkText } from '@avajeh/shared';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { LibItem, SubStatus } from '@/lib/types';
import { download, DownloadRecord, listDownloads, offlineSupported, removeDownload, renewLicense } from '@/lib/offline';
import { licenseValid } from '@/lib/hls';
import { BookCover } from '@/components/BookCover';
import { Badge, Btn, Card, ErrorBox, H, Row, Txt } from '@/components/ui';
import { C } from '@/lib/theme';
import { storeCheckout } from '@/lib/purchase';

export default function Library() {
  const { me, loading } = useAuth();
  const [items, setItems] = useState<LibItem[] | null>(null);
  const [sub, setSub] = useState<SubStatus | null>(null);
  const [dls, setDls] = useState<DownloadRecord[]>([]);
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (offlineSupported) setDls(await listDownloads().catch(() => []));
    if (!me) return;
    // نسخه‌های فروشگاهی: خریدهایی که پرداخت شده ولی تأییدشان نیمه‌کاره ماند، اینجا تمام می‌شوند
    await storeCheckout()?.recover().catch(() => 0);
    try { const [l, s] = await Promise.all([api<LibItem[]>('/me/library'), api<SubStatus>('/me/subscription')]); setItems(l); setSub(s); setErr(null); }
    catch (e) { setErr((e as Error).message); }
  }, [me]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const play = (i: { bookId: string; title: string; coverUrl?: string | null }, type: 'audio' | 'video', offline = false) =>
    router.push({ pathname: '/player', params: { bookId: i.bookId, type, title: i.title, cover: i.coverUrl ?? '', ...(offline ? { offline: '1' } : {}) } });
  async function dl(i: LibItem, type: 'audio' | 'video') {
    const k = `${i.bookId}:${type}`; setErr(null); setProgress((p) => ({ ...p, [k]: 0 }));
    try { await download(i.bookId, type, i.title, (x) => setProgress((p) => ({ ...p, [k]: x })), me ? watermarkText(me.mobile) : undefined); await load(); }
    catch (e) { setErr((e as Error).message); } finally { setProgress((p) => { const n = { ...p }; delete n[k]; return n; }); }
  }
  const has = (bookId: string, type: string) => dls.find((d) => d.bookId === bookId && d.type === type);

  if (!loading && !me) return (
    <View style={s.empty}><H>کتابخانه من</H><Txt muted>برای دیدن کتاب‌هایتان وارد شوید.</Txt><Btn title="ورود | ثبت‌نام" onPress={() => router.push('/login')} />
      {dls.length > 0 && <Btn kind="outline" title="پخش دانلودها بدون ورود" onPress={() => play(dls[0], dls[0].type, true)} />}</View>
  );
  return (
    <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={s.content} refreshControl={<RefreshControl refreshing={false} onRefresh={load} />}>
      <H size={28}>کتابخانه من</H>
      {sub?.active
        ? <Card><Txt weight="bold">{sub.active.plan.title} · فعال</Txt><View style={s.meter}><View style={[s.meterFill, { width: `${(sub.active.used / sub.active.quota) * 100}%` }]} /></View><Txt small muted>{toPersianDigits(sub.active.used)} از {toPersianDigits(sub.active.quota)} کتاب این ماه دریافت شده</Txt></Card>
        : <Card><Txt weight="bold">عضو نیستید</Txt><Txt small muted>با اشتراک، هر ماه ۲۰ کتاب با صوت و ویدیو دریافت کنید.</Txt><Btn kind="outline" title="خرید اشتراک" onPress={() => router.push('/subscription')} /></Card>}
      {err && <ErrorBox text={err} />}
      {items?.length === 0 && <Txt muted>هنوز کتابی در کتابخانه‌ی شما نیست.</Txt>}
      {items?.map((i) => (
        <Card key={i.bookId}>
          <Row>
            <BookCover title={i.title} coverUrl={i.coverUrl} size={64} />
            <View style={{ flex: 1, gap: 4 }}>
              <Txt weight="bold">{i.title}</Txt>
              <Badge tone={i.package === 'bundle' ? 'teal' : 'violet'} text={i.purchase === 'bundle' ? 'خرید صوتی + تصویری' : i.purchase === 'audio' && i.viaSubscription ? 'خرید صوتی · ویدیو با اشتراک' : i.purchase ? 'خرید فقط صوتی' : 'دریافت با اشتراک'} />
            </View>
          </Row>
          <Row>
            <Btn title="پخش صوت" onPress={() => play(i, 'audio')} />
            {i.package === 'bundle' && <Btn kind="teal" title="پخش ویدیو" onPress={() => play(i, 'video')} />}
          </Row>
          {offlineSupported && (
            <Row>
              {(['audio', ...(i.package === 'bundle' ? ['video'] : [])] as ('audio' | 'video')[]).map((t) => {
                const k = `${i.bookId}:${t}`; const d = has(i.bookId, t); const label = t === 'audio' ? 'صوت' : 'ویدیو';
                return progress[k] !== undefined ? <Badge key={t} text={`دانلود ${label}: ${toPersianDigits(progress[k])}٪`} />
                  : d ? <Badge key={t} tone="ok" text={`${label} دانلود شد · ${formatSize(d.bytes)}`} />
                  : <Btn key={t} kind="outline" title={`دانلود رمزگذاری‌شده‌ی ${label}`} onPress={() => dl(i, t)} />;
              })}
            </Row>
          )}
        </Card>
      ))}
      {offlineSupported && dls.length > 0 && (<>
        <H size={22}>دانلودهای این گوشی</H>
        {dls.map((d) => (
          <Card key={`${d.bookId}:${d.type}`}>
            <Txt weight="bold">{d.title} · {d.type === 'audio' ? 'صوت' : 'ویدیو'}</Txt>
            <Txt small muted>{licenseValid(d.licenseExpiresAt) ? `مجوز آفلاین تا ${new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium' }).format(new Date(d.licenseExpiresAt))}` : 'مجوز منقضی شده؛ با اینترنت تمدید کنید'}</Txt>
            <Row>
              {licenseValid(d.licenseExpiresAt) && <Btn title="پخش آفلاین" onPress={() => play(d, d.type, true)} />}
              {me && <Btn kind="ghost" title="تمدید مجوز" onPress={async () => { try { await renewLicense(d); await load(); } catch (e) { setErr((e as Error).message); } }} />}
              <Btn kind="danger" title="حذف" onPress={async () => { await removeDownload(d); await load(); }} />
            </Row>
          </Card>
        ))}
      </>)}
    </ScrollView>
  );
}
const s = StyleSheet.create({
  content: { padding: 16, paddingTop: 48, gap: 14, paddingBottom: 40 },
  empty: { flex: 1, padding: 24, paddingTop: 64, gap: 14, backgroundColor: C.bg },
  meter: { height: 8, borderRadius: 4, backgroundColor: C.border, overflow: 'hidden', flexDirection: 'row' },
  meterFill: { height: 8, backgroundColor: C.violet },
});
