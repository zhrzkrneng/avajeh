import { useCallback, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { formatToman, toLatinDigits, toPersianDigits } from '@avajeh/shared';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { payCart } from '@/lib/purchase';
import { BookCover } from '@/components/BookCover';
import { Badge, Btn, Card, ErrorBox, H, InfoBox, Loading, Row, Screen, Txt } from '@/components/ui';
import { C, F } from '@/lib/theme';

interface CartLine { bookId: string; title: string; coverUrl: string | null; package: 'audio' | 'bundle'; kind: 'audio' | 'bundle' | 'upgrade'; price: number }
interface CartView { items: CartLine[]; removed: { title: string; reason: string }[]; subtotal: number }
const kindLabel = { audio: 'فقط صوتی', bundle: 'صوتی + تصویری', upgrade: 'ارتقا به صوتی + تصویری' };

/** سبد خرید اپ (فقط نسخه‌ی مستقیم؛ نسخه‌های فروشگاهی سبد ندارند و هر کتاب جدا از فروشگاه خریده می‌شود). */
export default function CartScreen() {
  const { me } = useAuth();
  const [cart, setCart] = useState<CartView | null>(null);
  const [code, setCode] = useState('');
  const [coupon, setCoupon] = useState<{ code: string; percent: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => { if (me) api<CartView>('/cart').then(setCart).catch((e) => setErr(e.message)); }, [me]);
  useFocusEffect(load);

  if (!me) return <Screen><Txt>برای دیدن سبد وارد شوید.</Txt><Btn title="ورود | ثبت‌نام" onPress={() => router.push('/login')} /></Screen>;
  if (!cart) return err ? <Screen><ErrorBox text={err} /></Screen> : <Loading />;
  const discount = coupon ? Math.round((cart.subtotal * coupon.percent) / 100) : 0;
  const total = cart.subtotal - discount;

  async function remove(bookId: string) { try { setCart(await api<CartView>(`/cart/items/${bookId}`, { method: 'DELETE' })); } catch (e) { setErr((e as Error).message); } }
  async function applyCoupon() {
    setErr(null);
    try { setCoupon(await api('/cart/coupon', { method: 'POST', body: JSON.stringify({ code: toLatinDigits(code.trim()) }) })); }
    catch (e) { setCoupon(null); setErr(e instanceof ApiError ? e.message : 'خطا'); }
  }
  async function pay() {
    setBusy(true); setErr(null);
    try { const orderId = await payCart(coupon?.code); router.replace({ pathname: '/checkout/result', params: { order: orderId } }); }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'پرداخت آغاز نشد؛ دوباره تلاش کنید'); load(); }
    finally { setBusy(false); }
  }

  return (
    <Screen>
      <H size={26}>سبد خرید</H>
      {cart.removed.map((r, i) => <InfoBox key={i} text={`«${r.title}» از سبد حذف شد: ${r.reason}`} />)}
      {cart.items.length === 0 ? (<>
        <Txt muted>سبد خرید شما خالی است.</Txt>
        <Btn kind="outline" title="دیدن کتاب‌ها" onPress={() => router.replace('/')} />
      </>) : (<>
        {cart.items.map((it) => (
          <Card key={it.bookId}>
            <Row style={{ gap: 12, alignItems: 'flex-start' }}>
              <BookCover title={it.title} coverUrl={it.coverUrl} size={64} />
              <View style={{ flex: 1, gap: 4 }}>
                <Txt weight="bold">{it.title}</Txt>
                <Row><Badge tone={it.package === 'bundle' ? 'teal' : 'violet'} text={kindLabel[it.kind]} /></Row>
                <Txt weight="bold">{formatToman(it.price)} تومان</Txt>
              </View>
            </Row>
            <Btn kind="ghost" title="حذف از سبد" onPress={() => remove(it.bookId)} />
          </Card>
        ))}
        <Card>
          <Txt weight="bold">کد تخفیف</Txt>
          <Row style={{ gap: 8 }}>
            <TextInput value={code} onChangeText={setCode} autoCapitalize="characters" placeholder="مثلاً AVAJEH10" placeholderTextColor={C.elephant} accessibilityLabel="کد تخفیف" style={s.input} />
            <Btn kind="outline" title="اعمال" onPress={applyCoupon} disabled={!code.trim()} />
          </Row>
          {coupon && <Txt small style={{ color: C.success }}>کد {coupon.code} اعمال شد: {toPersianDigits(coupon.percent)}٪ تخفیف</Txt>}
        </Card>
        <Card>
          <Row style={{ justifyContent: 'space-between' }}><Txt>جمع</Txt><Txt>{formatToman(cart.subtotal)} تومان</Txt></Row>
          {discount > 0 && <Row style={{ justifyContent: 'space-between' }}><Txt>تخفیف</Txt><Txt style={{ color: C.success }}>−{formatToman(discount)} تومان</Txt></Row>}
          <Row style={{ justifyContent: 'space-between' }}><Txt weight="bold">مبلغ قابل پرداخت</Txt><Txt weight="bold">{formatToman(total)} تومان</Txt></Row>
          {err && <ErrorBox text={err} />}
          <Btn title={total > 0 ? 'پرداخت با زرین‌پال' : 'دریافت رایگان'} busy={busy} onPress={pay} />
          <Txt small muted>صفحه‌ی امن درگاه داخل اپ باز می‌شود و پس از پرداخت، خودکار به آواژه برمی‌گردید.</Txt>
        </Card>
      </>)}
    </Screen>
  );
}
const s = StyleSheet.create({ input: { flex: 1, minHeight: 48, borderWidth: 1, borderColor: C.border, borderRadius: 12, paddingHorizontal: 12, fontFamily: F.body, fontSize: 16, color: C.charcoal, backgroundColor: C.white, textAlign: 'right' } });
