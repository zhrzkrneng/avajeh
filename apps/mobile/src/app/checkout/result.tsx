import { useEffect, useState } from 'react';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { formatToman, toPersianDigits } from '@avajeh/shared';
import { api } from '@/lib/api';
import { Badge, Btn, Card, ErrorBox, H, Loading, Screen, Txt } from '@/components/ui';

interface Order { id: string; status: 'pending' | 'paid' | 'failed' | 'cancelled'; total: number; refId: string | null; items: { kind: string }[] }

/**
 * نتیجه‌ی پرداخت. هم با بازگشت از درگاه (avajeh://checkout/result?order=…) و هم پس از پرداخت فروشگاه باز می‌شود.
 * وضعیت همیشه از سرور خوانده می‌شود؛ تا چند ثانیه اگر «در انتظار» بود دوباره می‌پرسد.
 */
export default function CheckoutResult() {
  const { order } = useLocalSearchParams<{ order?: string }>();
  const [o, setO] = useState<Order | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!order) { setErr('سفارش مشخص نیست'); return; }
    let tries = 0; let stop = false;
    const tick = async () => {
      try {
        const r = await api<Order>(`/me/orders/${order}`);
        if (stop) return;
        setO(r);
        if (r.status === 'pending' && ++tries < 5) setTimeout(tick, 2000);
      } catch (e) { if (!stop) setErr((e as Error).message); }
    };
    tick();
    return () => { stop = true; };
  }, [order]);

  if (err) return <Screen><ErrorBox text={err} /><Btn title="بازگشت به خانه" onPress={() => router.replace('/')} /></Screen>;
  if (!o) return <Loading />;
  const sub = o.items.some((i) => i.kind === 'subscription');
  return (
    <Screen>
      <Stack.Screen options={{ title: 'نتیجه‌ی پرداخت' }} />
      {o.status === 'paid' ? (<Card>
        <Badge tone="ok" text="پرداخت موفق" />
        <H size={24}>{sub ? 'اشتراک شما فعال شد' : 'کتاب به کتابخانه‌ی شما اضافه شد'}</H>
        <Txt>مبلغ: {formatToman(o.total)} تومان</Txt>
        {o.refId && <Txt small muted>کد پیگیری: {toPersianDigits(o.refId)}</Txt>}
        <Btn title={sub ? 'انتخاب کتاب با اشتراک' : 'رفتن به کتابخانه'} onPress={() => router.replace(sub ? '/' : '/library')} />
      </Card>) : o.status === 'pending' ? (<Card>
        <Badge tone="gray" text="در انتظار" />
        <H size={22}>پرداخت هنوز تأیید نشده است</H>
        <Txt muted>اگر مبلغ از حساب شما کم شده، نگران نباشید: تا چند دقیقه‌ی دیگر یا تأیید می‌شود یا بانک آن را برمی‌گرداند.</Txt>
        <Btn kind="outline" title="کتابخانه" onPress={() => router.replace('/library')} />
      </Card>) : (<Card>
        <Badge tone="coral" text="پرداخت ناموفق" />
        <H size={22}>پرداخت انجام نشد</H>
        <Txt muted>اگر مبلغی از حساب شما کم شده باشد، چون پرداخت تأیید نشده، بانک آن را به حسابتان برمی‌گرداند.</Txt>
        <Btn title={sub ? 'بازگشت به اشتراک' : 'بازگشت به سبد'} onPress={() => router.replace(sub ? '/subscription' : '/cart')} />
      </Card>)}
    </Screen>
  );
}
