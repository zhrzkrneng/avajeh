import { useEffect } from 'react';
import { I18nManager, Platform } from 'react-native';
import { Stack } from 'expo-router/stack';
import { StatusBar } from 'expo-status-bar';
import { useFonts, Vazirmatn_400Regular, Vazirmatn_500Medium, Vazirmatn_700Bold } from '@expo-google-fonts/vazirmatn';
import { Lalezar_400Regular } from '@expo-google-fonts/lalezar';
import { AuthProvider, useAuth } from '@/lib/auth';
import { storeCheckout } from '@/lib/purchase';
import { PlayerProvider } from '@/lib/player-context';
import { Loading } from '@/components/ui';
import { C, F } from '@/lib/theme';

// چیدمان راست‌به‌چپ برای کل اپ (روی اندروید/iOS پس از اولین اجرا اعمال می‌شود)
if (Platform.OS !== 'web' && !I18nManager.isRTL) { I18nManager.allowRTL(true); I18nManager.forceRTL(true); }

/** پس از ورود، خریدهای نیمه‌کاره‌ی بازار/مایکت را تکمیل می‌کند (در نسخه‌ی مستقیم کاری نمی‌کند). */
function StoreRecovery() {
  const { me } = useAuth();
  useEffect(() => { if (me) storeCheckout()?.recover().catch(() => 0); }, [me]);
  return null;
}

export default function RootLayout() {
  const [loaded] = useFonts({ Vazirmatn_400Regular, Vazirmatn_500Medium, Vazirmatn_700Bold, Lalezar_400Regular });
  useEffect(() => { if (Platform.OS === 'web') { document.documentElement.dir = 'rtl'; document.documentElement.lang = 'fa'; } }, []);
  if (!loaded) return <Loading />;
  return (
    <AuthProvider>
      <PlayerProvider>
      <StatusBar style="dark" />
      <StoreRecovery />
      <Stack screenOptions={{ headerTitleStyle: { fontFamily: F.bold }, headerTintColor: C.violet, contentStyle: { backgroundColor: C.bg }, headerBackTitle: 'بازگشت' }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="login" options={{ title: 'ورود یا ثبت‌نام', presentation: 'modal' }} />
        <Stack.Screen name="book/[slug]" options={{ title: 'کتاب' }} />
        <Stack.Screen name="cart" options={{ title: 'سبد خرید' }} />
        <Stack.Screen name="subscription" options={{ title: 'اشتراک' }} />
        <Stack.Screen name="checkout/result" options={{ title: 'نتیجه‌ی پرداخت' }} />
        <Stack.Screen name="player" options={{ title: 'در حال پخش', headerStyle: { backgroundColor: C.charcoal }, headerTintColor: C.white }} />
      </Stack>
    </PlayerProvider>
    </AuthProvider>
  );
}
