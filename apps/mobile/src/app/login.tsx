import { useEffect, useState } from 'react';
import { StyleSheet, TextInput } from 'react-native';
import { router } from 'expo-router';
import { normalizeIranMobile, toLatinDigits, toPersianDigits } from '@avajeh/shared';
import { ApiError, publicApi, TokenPair } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Btn, ErrorBox, H, InfoBox, Row, Screen, Txt } from '@/components/ui';
import { C, F } from '@/lib/theme';

export default function Login() {
  const { loginWith } = useAuth();
  const [step, setStep] = useState<'mobile' | 'code'>('mobile');
  const [mobile, setMobile] = useState('');
  const [code, setCode] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  // فقط حالت نمایشی سرور (DEMO_MODE): پیامک واقعی نیست و کد در پاسخ می‌آید
  const [devCode, setDevCode] = useState<string | null>(null);
  useEffect(() => { if (resendIn <= 0) return; const t = setTimeout(() => setResendIn((x) => x - 1), 1000); return () => clearTimeout(t); }, [resendIn]);

  async function request() {
    setErr(null);
    const m = normalizeIranMobile(mobile);
    if (!m) { setErr('شماره موبایل را به شکل ۰۹۱۲۳۴۵۶۷۸۹ وارد کنید'); return; }
    setBusy(true);
    try { const r = await publicApi<{ mobile: string; resendIn: number; devCode?: string }>('/auth/otp/request', { method: 'POST', body: JSON.stringify({ mobile: m }) }); setMobile(r.mobile); setResendIn(r.resendIn); setDevCode(r.devCode ?? null); setStep('code'); }
    catch (e) { if (e instanceof ApiError && typeof e.data?.retryAfter === 'number') { setResendIn(e.data.retryAfter); setMobile(m); setStep('code'); } setErr((e as Error).message); }
    finally { setBusy(false); }
  }
  async function verify() {
    setErr(null);
    const c = toLatinDigits(code).trim();
    if (!/^\d{5}$/.test(c)) { setErr('کد ۵ رقمی را کامل وارد کنید'); return; }
    setBusy(true);
    try { await loginWith(await publicApi<TokenPair>('/auth/otp/verify', { method: 'POST', body: JSON.stringify({ mobile, code: c }) })); router.back(); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <Screen>
      {step === 'mobile' ? (<>
        <H>ورود یا ثبت‌نام</H>
        <Txt muted>شماره موبایل خود را وارد کنید تا کد ورود پیامک شود.</Txt>
        <TextInput value={mobile} onChangeText={setMobile} keyboardType="phone-pad" autoComplete="tel" placeholder="۰۹۱۲ ۳۴۵ ۶۷۸۹" placeholderTextColor={C.elephant} accessibilityLabel="شماره موبایل" style={s.input} />
        {err && <ErrorBox text={err} />}
        <Btn title="دریافت کد" onPress={request} busy={busy} />
      </>) : (<>
        <H>کد تأیید</H>
        <Txt muted>کد ۵ رقمی پیامک‌شده به {toPersianDigits(mobile)} را وارد کنید.</Txt>
        {devCode && <InfoBox text={`نسخه‌ی نمایشی است و پیامک واقعی فرستاده نمی‌شود. کد شما: ${toPersianDigits(devCode)}`} />}
        <TextInput value={code} onChangeText={setCode} keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={5} accessibilityLabel="کد تأیید" style={[s.input, s.code]} autoFocus />
        {err && <ErrorBox text={err} />}
        <Btn title="ورود" onPress={verify} busy={busy} />
        <Row style={{ justifyContent: 'space-between' }}>
          <Btn kind="ghost" title="ویرایش شماره" onPress={() => { setStep('mobile'); setCode(''); setErr(null); }} />
          {resendIn > 0 ? <Txt muted small>ارسال دوباره تا {toPersianDigits(resendIn)} ثانیه</Txt> : <Btn kind="ghost" title="ارسال دوباره" onPress={request} />}
        </Row>
      </>)}
    </Screen>
  );
}
const s = StyleSheet.create({
  input: { minHeight: 52, borderRadius: 12, backgroundColor: C.white, borderWidth: 1.5, borderColor: '#C9CACF', paddingHorizontal: 14, fontFamily: F.body, fontSize: 17, color: C.charcoal, textAlign: 'left' },
  code: { textAlign: 'center', letterSpacing: 12, fontSize: 24 },
});
