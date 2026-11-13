import { router } from 'expo-router';
import { toPersianDigits } from '@avajeh/shared';
import { useAuth } from '@/lib/auth';
import { usesStoreBilling } from '@/lib/purchase';
import { usePlayer } from '@/lib/player-context';
import { Btn, Card, H, Screen, Txt } from '@/components/ui';

export default function Account() {
  const { me, logout } = useAuth();
  const { stop } = usePlayer();
  return (
    <Screen>
      <H size={28}>حساب کاربری</H>
      {me ? (<>
        <Card><Txt weight="bold">{me.name ?? 'کاربر آواژه'}</Txt><Txt muted>{toPersianDigits(me.mobile)}</Txt></Card>
        <Btn kind="outline" title="اشتراک آواژه" onPress={() => router.push('/subscription')} />
        {!usesStoreBilling && <Btn kind="outline" title="سبد خرید" onPress={() => router.push('/cart')} />}
        <Btn kind="ghost" title="دانلودها و دستگاه‌ها" onPress={() => router.push('/library')} />
        <Btn kind="danger" title="خروج از حساب" onPress={() => { stop(); logout(); }} />
      </>) : (<>
        <Txt muted>برای خرید، کتابخانه و دانلود وارد شوید.</Txt>
        <Btn title="ورود | ثبت‌نام" onPress={() => router.push('/login')} />
      </>)}
      <Txt small muted>نسخه‌ی ۰٫۱</Txt>
    </Screen>
  );
}
