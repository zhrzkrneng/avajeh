import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useVideoPlayer, VideoView } from 'expo-video';
import { formatDuration, formatToman, toPersianDigits } from '@avajeh/shared';
import { api, ApiError, publicApi } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { API_ORIGIN, canLinkToWebPurchase, WEB_URL } from '@/lib/config';
import type { Access, PublicBook } from '@/lib/types';
import { BookCover } from '@/components/BookCover';
import { Badge, Btn, Card, ErrorBox, H, Loading, Row, Screen, Txt } from '@/components/ui';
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
  const [busy, setBusy] = useState(false);
  useEffect(() => { publicApi<PublicBook>(`/books/${encodeURIComponent(slug)}`).then(setBook).catch((e) => setErr(e.message)); }, [slug]);
  const loadAccess = useCallback(() => { if (me && book) api<Access>(`/me/access/${book.id}`).then(setAccess).catch(() => setAccess(null)); }, [me, book]);
  useEffect(loadAccess, [loadAccess]);

  if (err) return <Screen><ErrorBox text={err} /></Screen>;
  if (!book) return <Loading />;
  const base = `${API_ORIGIN}/api/v1/books/${encodeURIComponent(book.slug)}/preview`;
  const owned = access?.effective;
  async function redeem() {
    setBusy(true); setErr(null);
    try { await api(`/subscriptions/redeem/${book!.id}`, { method: 'POST' }); loadAccess(); router.push('/library'); }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'خطا'); } finally { setBusy(false); }
  }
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
          <Txt weight="bold">قیمت بسته‌ها</Txt>
          <Row style={{ justifyContent: 'space-between' }}><Txt>فقط صوتی</Txt><Txt weight="bold">{formatToman(book.finalPriceAudio)} تومان</Txt></Row>
          {book.finalPriceBundle != null && <Row style={{ justifyContent: 'space-between' }}><Txt>صوتی + تصویری</Txt><Txt weight="bold">{formatToman(book.finalPriceBundle)} تومان</Txt></Row>}
          {canLinkToWebPurchase ? (<>
            <Btn title="خرید در وب‌سایت آواژه" onPress={() => WebBrowser.openBrowserAsync(`${WEB_URL}/books/${encodeURIComponent(book.slug)}`)} />
            <Txt small muted>پرداخت در مرورگر امن انجام می‌شود؛ پس از پرداخت، کتاب در کتابخانه‌ی اپ ظاهر می‌شود.</Txt>
          </>) : <Txt small muted>این کتاب هنوز در کتابخانه‌ی شما نیست.</Txt>}
        </>)}
      </Card>
      {access?.subscription && owned !== 'bundle' && (
        <Card style={{ backgroundColor: C.coralSoft, borderColor: C.coralSoft }}>
          <Txt weight="bold" style={{ color: C.coralDark }}>عضو آواژه هستید</Txt>
          <Txt small style={{ color: C.coralDark }}>باقی‌مانده‌ی این ماه: {toPersianDigits(access.subscription.remaining)} از {toPersianDigits(access.subscription.quota)}</Txt>
          <Btn kind="coral" title={access.canRedeem ? 'دریافت با اشتراک' : 'سهمیه‌ی این ماه تمام شده'} disabled={!access.canRedeem} busy={busy} onPress={redeem} />
        </Card>
      )}
      {!me && <Btn kind="ghost" title="برای دریافت با اشتراک وارد شوید" onPress={() => router.push('/login')} />}
      {book.description && <Card><Txt weight="bold">درباره‌ی کتاب</Txt><Txt>{book.description}</Txt></Card>}
    </Screen>
  );
}
const s = StyleSheet.create({ pv: { width: '100%', aspectRatio: 16 / 9, borderRadius: 12, backgroundColor: '#000' } });
