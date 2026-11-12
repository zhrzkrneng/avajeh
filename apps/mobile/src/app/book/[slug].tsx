import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { formatDuration, formatToman, toPersianDigits } from '@avajeh/shared';
import { api, ApiError, publicApi } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { API_ORIGIN, STORE } from '@/lib/config';
import { buyBookFromStore, usesStoreBilling } from '@/lib/purchase';
import type { Access, PublicBook } from '@/lib/types';
import { BookCover } from '@/components/BookCover';
import { Badge, Btn, Card, ErrorBox, H, InfoBox, Loading, Row, Screen, Txt } from '@/components/ui';
import { C } from '@/lib/theme';

function Preview({ uri, video }: { uri: string; video: boolean }) {
  const player = useVideoPlayer(uri);
  const [on, setOn] = useState(false);
  return (
    <View style={{ gap: 8 }}>
      {video && on && <VideoView player={player} style={s.pv} contentFit="contain" nativeControls />}
      {!video && <VideoView player={player} style={{ width: 1, height: 1, opacity: 0 }} />}
      <Btn kind={video ? 'teal' : 'outline'} title={on ? 'توقف پیش‌نمایش' : video ? 'تماشای پیش‌نمایش ویدیو' : 'شنیدن پیش‌نمایش صوت'} onPress={() => { if (on) { player.pause(); setOn(false); } else { setOn(true); player.play(); } }} />
    </View>
  );
}

export default function BookScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { me } = useAuth();
  const [book, setBook] = useState<PublicBook | null>(null);
  const [access, setAccess] = useState<Access | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  useEffect(() => { publicApi<PublicBook>(`/books/${encodeURIComponent(slug)}`).then(setBook).catch((e) => setErr(e.message)); }, [slug]);
  const loadAccess = useCallback(() => { if (me && book) api<Access>(`/me/access/${book.id}`).then(setAccess).catch(() => setAccess(null)); }, [me, book]);
  useEffect(loadAccess, [loadAccess]);

  if (err) return <Screen><ErrorBox text={err} /></Screen>;
  if (!book) return <Loading />;
  const base = `${API_ORIGIN}/api/v1/books/${encodeURIComponent(book.slug)}/preview`;
  const owned = access?.effective;
  async function redeem() {
    setBusy('redeem'); setErr(null);
    try { await api(`/subscriptions/redeem/${book!.id}`, { method: 'POST' }); loadAccess(); router.push('/library'); }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'خطا'); } finally { setBusy(null); }
  }
  /** نسخه‌ی مستقیم: به سبد و پرداخت زرین‌پال؛ نسخه‌ی فروشگاهی: پنجره‌ی پرداخت بازار/مایکت */
  async function buy(pkg: 'audio' | 'bundle') {
    if (!me) { router.push('/login'); return; }
    setBusy(pkg); setErr(null); setInfo(null);
    try {
      if (usesStoreBilling) {
        const r = await buyBookFromStore({ bookId: book!.id, package: pkg });
        if (r.status === 'paid') { loadAccess(); router.push({ pathname: '/checkout/result', params: { order: r.orderId } }); }
        else if (r.status === 'pending') setInfo(r.message);
      } else {
        await api(`/cart/items/${book!.id}`, { method: 'PUT', body: JSON.stringify({ package: pkg }) });
        router.push('/cart');
      }
    } catch (e) { setErr(e instanceof ApiError ? e.message : 'خرید انجام نشد؛ دوباره تلاش کنید'); }
    finally { setBusy(null); }
  }
  const storeName = STORE === 'bazaar' ? 'بازار' : 'مایکت';
  const buyTitle = (price: number) => `${usesStoreBilling ? 'خرید' : 'افزودن به سبد'} · ${formatToman(price)} تومان`;
  return (
    <Screen>
      <Stack.Screen options={{ title: book.title }} />
      <View style={{ alignItems: 'center' }}><BookCover title={book.title} coverUrl={book.coverUrl} size={220} /></View>
      <Row><Badge text="کتاب صوتی" />{book.hasVideo && <Badge tone="teal" text="ویدیو دارد" />}</Row>
      <H size={26}>{book.title}</H>
      <Card>
        <Txt><Txt weight="bold">نویسنده: </Txt>{book.authors.join('، ') || '—'}</Txt>
        <Txt><Txt weight="bold">گوینده: </Txt>{book.narrators.join('، ') || '—'}</Txt>
        {book.audio && <Txt><Txt weight="bold">فایل صوتی: </Txt>{formatDuration(book.audio.durationSeconds)}</Txt>}
        {book.video && <Txt><Txt weight="bold">فایل ویدیو: </Txt>{formatDuration(book.video.durationSeconds)}{book.video.quality ? ` · ${book.video.quality}` : ''}</Txt>}
      </Card>
      {(book.audio?.hasPreview || book.video?.hasPreview) && (
        <Card>
          <Txt weight="bold">پیش‌نمایش کوتاه</Txt>
          {book.audio?.hasPreview && <Preview uri={`${base}/audio`} video={false} />}
          {book.video?.hasPreview && <Preview uri={`${base}/video`} video />}
        </Card>
      )}
      <Card>
        {owned === 'bundle' || (owned === 'audio' && !access?.canUpgrade && !access?.canRedeem) ? (<>
          <Badge tone="ok" text="در کتابخانه‌ی شماست" />
          <Btn title="رفتن به کتابخانه" onPress={() => router.push('/library')} />
        </>) : (<>
          <Txt weight="bold">خرید این کتاب</Txt>
          {access?.purchase === 'audio' ? (access.canUpgrade && access.upgradePrice != null && (<>
            <Txt small muted>نسخه‌ی صوتی را دارید؛ ویدیو را با پرداخت مابه‌التفاوت اضافه کنید.</Txt>
            <Btn kind="teal" title={`ارتقا به صوتی + تصویری · ${formatToman(access.upgradePrice)} تومان`} busy={busy === 'bundle'} disabled={!!busy} onPress={() => buy('bundle')} />
          </>)) : (<>
            <Txt small>فقط صوتی</Txt>
            <Btn kind="outline" title={buyTitle(book.finalPriceAudio)} busy={busy === 'audio'} disabled={!!busy} onPress={() => buy('audio')} />
            {book.finalPriceBundle != null && (<>
              <Txt small>صوتی + تصویری</Txt>
              <Btn title={buyTitle(book.finalPriceBundle)} busy={busy === 'bundle'} disabled={!!busy} onPress={() => buy('bundle')} />
            </>)}
          </>)}
          {info && <InfoBox text={info} />}
          <Txt small muted>{usesStoreBilling ? `پرداخت با حساب ${storeName} انجام می‌شود.` : 'پرداخت با درگاه امن زرین‌پال داخل اپ.'}</Txt>
        </>)}
      </Card>
      {access?.subscription && owned !== 'bundle' && (
        <Card style={{ backgroundColor: C.coralSoft, borderColor: C.coralSoft }}>
          <Txt weight="bold" style={{ color: C.coralDark }}>عضو آواژه هستید</Txt>
          <Txt small style={{ color: C.coralDark }}>باقی‌مانده‌ی این ماه: {toPersianDigits(access.subscription.remaining)} از {toPersianDigits(access.subscription.quota)}</Txt>
          <Btn kind="coral" title={access.canRedeem ? 'دریافت با اشتراک' : 'سهمیه‌ی این ماه تمام شده'} disabled={!access.canRedeem} busy={busy === 'redeem'} onPress={redeem} />
        </Card>
      )}
      {!me && <Btn kind="ghost" title="برای دریافت با اشتراک وارد شوید" onPress={() => router.push('/login')} />}
      {book.description && <Card><Txt weight="bold">درباره‌ی کتاب</Txt><Txt>{book.description}</Txt></Card>}
    </Screen>
  );
}
const s = StyleSheet.create({ pv: { width: '100%', aspectRatio: 16 / 9, borderRadius: 12, backgroundColor: '#000' } });
