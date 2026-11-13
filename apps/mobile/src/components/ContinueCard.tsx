import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { toPersianDigits } from '@avajeh/shared';
import { Txt } from './ui';
import { C, F } from '@/lib/theme';

export interface ContinueItem { bookId: string; slug: string; title: string; coverUrl: string | null; type: 'audio' | 'video'; position: number; duration: number | null; percent: number | null }

/** کارت «ادامه‌ی شنیدن» (طرح تأییدشده‌ی خانه‌ی اپ): آخرین کتاب نیمه‌کاره؛ لمس ← پخش از همان‌جا. */
export function ContinueCard({ item, more }: { item: ContinueItem; more: number }) {
  const pct = item.percent ?? 0;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`ادامه‌ی ${item.title}، ${toPersianDigits(pct)} درصد`} style={s.card}
      onPress={() => router.push({ pathname: '/player', params: { bookId: item.bookId, type: item.type, title: item.title, cover: item.coverUrl ?? '' } })}>
      <Txt style={s.h}>ادامه‌ی شنیدن</Txt>
      <Txt small style={s.sub} numberOfLines={1}>{item.title} · {item.type === 'video' ? 'ویدیو' : 'صوت'}{item.percent != null ? `، ${toPersianDigits(pct)}٪ شنیده‌شده` : ''}</Txt>
      <View style={s.track} accessibilityElementsHidden><View style={[s.fill, { width: `${Math.max(3, pct)}%` }]} /></View>
      {more > 0 && <Txt small style={s.sub}>و {toPersianDigits(more)} کتاب نیمه‌کاره‌ی دیگر در کتابخانه</Txt>}
    </Pressable>
  );
}
const s = StyleSheet.create({
  card: { borderRadius: 20, backgroundColor: C.violetDeep, padding: 20, gap: 8 },
  h: { color: C.white, fontFamily: F.bold, fontSize: 20 },
  sub: { color: '#DDD6FE' },
  track: { height: 5, borderRadius: 3, backgroundColor: C.violetDark, overflow: 'hidden' },
  fill: { height: 5, borderRadius: 3, backgroundColor: C.white },
});
