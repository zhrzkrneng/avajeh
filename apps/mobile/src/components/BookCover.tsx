import { Image, StyleSheet, Text, View } from 'react-native';
import { assetUrl } from '@/lib/config';
import { C, F } from '@/lib/theme';

export function BookCover({ title, coverUrl, size }: { title: string; coverUrl: string | null; size: number }) {
  const src = assetUrl(coverUrl);
  return (
    <View style={[s.box, { width: size, height: size, borderRadius: size > 80 ? 14 : 8 }]}>
      {src ? <Image source={{ uri: src }} style={StyleSheet.absoluteFill} accessibilityLabel={`جلد کتاب ${title}`} /> : size > 80 && <Text style={s.t} numberOfLines={3}>{title}</Text>}
    </View>
  );
}
const s = StyleSheet.create({
  box: { backgroundColor: C.violetDeep, overflow: 'hidden', justifyContent: 'flex-end', padding: 10 },
  t: { color: C.white, fontFamily: F.bold, fontSize: 14 },
});
