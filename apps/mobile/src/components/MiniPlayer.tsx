import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useEvent } from 'expo';
import { usePlayer } from '@/lib/player-context';
import { BookCover } from './BookCover';
import { C, F } from '@/lib/theme';

/** پخش‌کننده‌ی کوچک بالای منوی پایین (طرح تأییدشده‌ی اپ). فقط وقتی چیزی بارگذاری شده دیده می‌شود. */
export function MiniPlayer() {
  const { player, now } = usePlayer();
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  if (!now) return null;
  const open = () => router.push({ pathname: '/player', params: { bookId: now.bookId, type: now.type, title: now.title, cover: now.cover ?? '', ...(now.offline ? { offline: '1' } : {}) } });
  return (
    <View style={s.wrap}>
      <Pressable accessibilityRole="button" accessibilityLabel={`باز کردن پخش‌کننده: ${now.title}`} onPress={open} style={s.info}>
        <BookCover title={now.title} coverUrl={now.cover} size={40} />
        <Text numberOfLines={1} style={s.title}>{now.title} · {now.type === 'video' ? 'ویدیو' : 'صوت'}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={isPlaying ? 'مکث' : 'پخش'} onPress={() => (isPlaying ? player.pause() : player.play())} style={s.btn} hitSlop={6}>
        <Text style={s.icon}>{isPlaying ? '❚❚' : '▶'}</Text>
      </Pressable>
    </View>
  );
}
const s = StyleSheet.create({
  wrap: { marginHorizontal: 10, marginBottom: 8, backgroundColor: C.charcoal, borderRadius: 16, paddingVertical: 10, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 10 },
  info: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  title: { flex: 1, color: C.white, fontFamily: F.medium, fontSize: 13, textAlign: 'right' },
  btn: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center' },
  icon: { color: C.charcoal, fontSize: 15, fontWeight: '700' },
});
