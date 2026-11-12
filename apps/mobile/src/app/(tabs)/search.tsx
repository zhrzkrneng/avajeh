import { useEffect, useState } from 'react';
import { FlatList, StyleSheet, TextInput, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { toPersianDigits } from '@avajeh/shared';
import { publicApi } from '@/lib/api';
import type { Paged, PublicBook } from '@/lib/types';
import { BookCard } from '@/components/BookCard';
import { ErrorBox, H, Screen, Txt } from '@/components/ui';
import { C, F } from '@/lib/theme';

export default function Search() {
  const params = useLocalSearchParams<{ category?: string; title?: string }>();
  const [q, setQ] = useState('');
  const [res, setRes] = useState<Paged<PublicBook> | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    const t = setTimeout(() => {
      const sp = new URLSearchParams({ limit: '30', ...(q ? { q } : {}), ...(params.category ? { category: params.category } : {}) });
      publicApi<Paged<PublicBook>>(`/books?${sp}`).then((r) => { setRes(r); setErr(null); }).catch((e) => setErr(e.message));
    }, 300);
    return () => clearTimeout(t);
  }, [q, params.category]);
  return (
    <Screen scroll={false}>
      <H size={26}>{params.title ?? 'جستجو'}</H>
      <TextInput value={q} onChangeText={setQ} placeholder="نام کتاب، نویسنده یا گوینده" placeholderTextColor={C.gray} accessibilityLabel="جستجو" style={s.input} />
      {err && <ErrorBox text={err} />}
      {res && <Txt muted small>{toPersianDigits(res.total)} کتاب</Txt>}
      <FlatList data={res?.items ?? []} numColumns={2} keyExtractor={(b) => b.id} columnWrapperStyle={{ gap: 14, flexDirection: 'row' }} contentContainerStyle={{ gap: 18, paddingBottom: 40 }}
        renderItem={({ item }) => <View style={{ flex: 1 }}><BookCard book={item} width={156} /></View>} ListEmptyComponent={res ? <Txt muted>کتابی پیدا نشد.</Txt> : undefined} />
    </Screen>
  );
}
const s = StyleSheet.create({ input: { minHeight: 48, borderRadius: 12, backgroundColor: C.white, borderWidth: 1.5, borderColor: '#C9CACF', paddingHorizontal: 14, fontFamily: F.body, fontSize: 15, textAlign: 'right', color: C.charcoal } });
