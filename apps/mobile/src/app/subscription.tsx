import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { formatToman, toPersianDigits } from '@avajeh/shared';
import { api, ApiError, publicApi } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { buyPlan, usesStoreBilling } from '@/lib/purchase';
import type { SubStatus } from '@/lib/types';
import { Badge, Btn, Card, ErrorBox, H, InfoBox, Loading, Row, Screen, Txt } from '@/components/ui';
import { C } from '@/lib/theme';

interface Plan { id: string; code: string; title: string; months: number; price: number; monthlyQuota: number }
const faDate = (d: string) => new Date(d).toLocaleDateString('fa-IR');

/** خرید اشتراک داخل اپ: نسخه‌ی مستقیم با زرین‌پال، نسخه‌های فروشگاهی با پرداخت بازار/مایکت. */
export default function SubscriptionScreen() {
  const { me } = useAuth();
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [status, setStatus] = useState<SubStatus | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  useEffect(() => { publicApi<Plan[]>('/subscription-plans').then(setPlans).catch((e) => setErr(e.message)); }, []);
  const load = useCallback(() => { if (me) api<SubStatus>('/me/subscription').then(setStatus).catch(() => undefined); }, [me]);
  useFocusEffect(load);

  async function buy(p: Plan) {
    if (!me) { router.push('/login'); return; }
    setBusy(p.id); setErr(null); setInfo(null);
    try {
      const r = await buyPlan(p.id);
      if (r.status === 'paid') router.push({ pathname: '/checkout/result', params: { order: r.orderId } });
      else if (r.status === 'pending') setInfo(r.message);
    } catch (e) { setErr(e instanceof ApiError ? e.message : 'خرید انجام نشد؛ دوباره تلاش کنید'); }
    finally { setBusy(null); load(); }
  }

  if (!plans) return err ? <Screen><ErrorBox text={err} /></Screen> : <Loading />;
  const monthly = plans.find((p) => p.months === 1);
  return (
    <Screen>
      <H size={28}>اشتراک آواژه</H>
      <Txt muted>هر ماه تا {toPersianDigits(plans[0]?.monthlyQuota ?? 20)} کتاب، هر کدام با صوت و ویدیو. سهمیه‌ی هر ماه فقط برای همان ماه است.</Txt>
      {status?.active && (
        <Card style={{ backgroundColor: C.coralSoft, borderColor: C.coralSoft }}>
          <Txt weight="bold" style={{ color: C.coralDark }}>اشتراک {status.active.plan.title} فعال است</Txt>
          <Txt small style={{ color: C.coralDark }}>باقی‌مانده‌ی این ماه: {toPersianDigits(status.active.remaining)} از {toPersianDigits(status.active.quota)} · تا {faDate(status.active.endsAt)}</Txt>
          <Txt small style={{ color: C.coralDark }}>خرید دوباره، اشتراک را از پایان دوره‌ی فعلی تمدید می‌کند.</Txt>
        </Card>
      )}
      {plans.map((p) => {
        const save = monthly && p.months > 1 ? Math.round(100 - (p.price / (monthly.price * p.months)) * 100) : 0;
        return (
          <Card key={p.id} style={p.months === 12 ? { borderColor: C.violet, borderWidth: 2 } : undefined}>
            <Row style={{ justifyContent: 'space-between' }}>
              <H size={22}>{p.title}</H>
              {save > 0 && <Badge tone="teal" text={`${toPersianDigits(save)}٪ صرفه‌جویی`} />}
            </Row>
            <Txt weight="bold" style={{ fontSize: 20 }}>{formatToman(p.price)} تومان</Txt>
            {p.months > 1 && <Txt small muted>ماهی {formatToman(Math.round(p.price / p.months))} تومان</Txt>}
            <View style={{ gap: 2 }}>
              <Txt small>• ماهانه {toPersianDigits(p.monthlyQuota)} کتاب با صوت و ویدیو</Txt>
              <Txt small>• دانلود رمزگذاری‌شده برای گوش دادن بدون اینترنت</Txt>
            </View>
            <Btn kind={p.months === 12 ? 'primary' : 'outline'} title={me ? 'خرید' : 'ورود و خرید'} busy={busy === p.id} disabled={!!busy && busy !== p.id} onPress={() => buy(p)} />
          </Card>
        );
      })}
      {info && <InfoBox text={info} />}
      {err && <ErrorBox text={err} />}
      <Txt small muted>{usesStoreBilling ? 'پرداخت با حساب فروشگاه انجام می‌شود. این خرید یک‌باره است و خودکار تمدید نمی‌شود.' : 'پرداخت با درگاه امن زرین‌پال داخل اپ. این خرید یک‌باره است و خودکار تمدید نمی‌شود.'}</Txt>
    </Screen>
  );
}
