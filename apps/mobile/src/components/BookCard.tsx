import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { formatToman, toPersianDigits } from '@avajeh/shared';
import type { PublicBook } from '@/lib/types';
import { BookCover } from './BookCover';
import { Badge, Txt } from './ui';

export function BookCard({ book, width = 132 }: { book: PublicBook; width?: number }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`کتاب ${book.title}`} onPress={() => router.push({ pathname: '/book/[slug]', params: { slug: book.slug } })} style={[s.card, { width }]}>
      <View>
        <BookCover title={book.title} coverUrl={book.coverUrl} size={width} />
        {book.discountPercent > 0 && <View style={s.off}><Badge tone="coral" text={`${toPersianDigits(book.discountPercent)}٪`} /></View>}
      </View>
      <Txt weight="bold" numberOfLines={2}>{book.title}</Txt>
      {book.narrators.length > 0 && <Txt small muted numberOfLines={1}>گوینده: {book.narrators.join('، ')}</Txt>}
      {book.hasVideo && <Badge tone="teal" text="ویدیو دارد" />}
      <Txt small weight="bold">از {formatToman(book.finalPriceAudio)} تومان</Txt>
    </Pressable>
  );
}
const s = StyleSheet.create({ card: { gap: 4 }, off: { position: 'absolute', top: 6, right: 6 } });
