import { useCallback, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { formatToman, toPersianDigits } from '@avajeh/shared';
import { api, publicApi } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { ContinueCard, ContinueItem } from '@/components/ContinueCard';
import type { Category, Paged, PublicBook } from '@/lib/types';
import { BookCard } from '@/components/BookCard';
import { Btn, Card, ErrorBox, H, Loading, Txt } from '@/components/ui';
import { C } from '@/lib/theme';

interface Plan { months: number; price: number; monthlyQuota: number }

export default function Home() {
  const [books, setBooks] = useState<PublicBook[] | null>(null);
  const [cats, setCats] = useState<Category[]>([]);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const { me } = useAuth();
  const [cont, setCont] = useState<ContinueItem[]>([]);
  const load = useCallback(async () => {
    try {
      const [b, c, p] = await Promise.all([publicApi<Paged<PublicBook>>('/books?limit=12'), publicApi<Category[]>('/categories'), publicApi<Plan[]>('/subscription-plans')]);
      setBooks(b.items); setCats(c); setPlan(p.find((x) => x.months === 1) ?? null); setErr(null);
    } catch (e) { setErr((e as Error).message); }
    // «ادامه‌ی شنیدن» فقط برای کاربر واردشده؛ خطای آن صفحه‌ی خانه را خراب نمی‌کند
    if (me) api<ContinueItem[]>('/me/continue').then(setCont).catch(() => setCont([])); else setCont([]);
  }, [me]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  return (
    <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={s.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
      <H size={30} style={{ marginTop: 8 }}>آواژه</H>
      <Pressable accessibilityRole="button" onPress={() => router.push('/search')} style={s.search}><Txt muted>جستجوی کتاب یا گوینده</Txt></Pressable>
      {cont[0] && <ContinueCard item={cont[0]} more={cont.length - 1} />}
      <View style={s.hero}>
        <H size={24} style={{ color: C.white }}>بشنو و ببین، هر جا که هستی</H>
        <Txt style={{ color: '#EDE9FE' }}>هر کتاب در دو بسته: فقط صوتی، یا صوتی همراه ویدیو.</Txt>
      </View>
      {<Card style={{ backgroundColor: C.coralSoft, borderColor: C.coralSoft }}>
        <H size={20} style={{ color: C.coralDark }}>عضویت آواژه</H>
        <Txt style={{ color: C.coralDark }} small>{plan ? `هر ماه ${toPersianDigits(plan.monthlyQuota)} کتاب، از ماهانه ${formatToman(plan.price)} تومان` : 'هر ماه ۲۰ کتاب با یک اشتراک'}</Txt>
        <Btn kind="coral" title="دیدن طرح‌های اشتراک" onPress={() => router.push('/subscription')} />
      </Card>}
      {err && <ErrorBox text={err} />}
      <H size={22}>تازه‌های آواژه</H>
      {books === null ? (err ? null : <Loading />) : books.length === 0 ? <Txt muted>هنوز کتابی منتشر نشده است.</Txt> : (
        <FlatList horizontal data={books} keyExtractor={(b) => b.id} renderItem={({ item }) => <BookCard book={item} />} ItemSeparatorComponent={() => <View style={{ width: 12 }} />} showsHorizontalScrollIndicator={false} />
      )}
      {cats.length > 0 && (<>
        <H size={22}>دسته‌ها</H>
        <View style={s.chips}>{cats.map((c) => (
          <Pressable key={c.id} accessibilityRole="button" onPress={() => router.push({ pathname: '/search', params: { category: c.slug, title: c.title } })} style={s.chip}><Txt weight="medium">{c.title}</Txt></Pressable>
        ))}</View>
      </>)}
    </ScrollView>
  );
}
const s = StyleSheet.create({
  content: { padding: 16, paddingTop: 48, gap: 16, paddingBottom: 40 },
  search: { minHeight: 48, borderRadius: 12, backgroundColor: C.surface2, justifyContent: 'center', paddingHorizontal: 14 },
  hero: { backgroundColor: C.violetDeep, borderRadius: 20, padding: 20, gap: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, paddingHorizontal: 14, borderRadius: 999, backgroundColor: C.white, borderWidth: 1, borderColor: C.border, justifyContent: 'center' },
});
