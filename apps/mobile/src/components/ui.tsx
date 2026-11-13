import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextProps, View, ViewProps, ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { C, F } from '@/lib/theme';

/** متن فارسی راست‌چین با وزیرمتن */
export function Txt({ style, weight = 'body', muted, small, ...p }: TextProps & { weight?: 'body' | 'medium' | 'bold'; muted?: boolean; small?: boolean }) {
  return <Text {...p} style={[s.txt, { fontFamily: F[weight] }, muted && { color: C.gray }, small && { fontSize: 13 }, style]} />;
}
/** تیتر با لاله‌زار */
export function H({ style, size = 26, ...p }: TextProps & { size?: number }) {
  return <Text {...p} accessibilityRole="header" style={[s.h, { fontSize: size, lineHeight: size * 1.55 }, style]} />;
}

export function Btn({ title, onPress, kind = 'primary', disabled, busy, style }: { title: string; onPress?: () => void; kind?: 'primary' | 'outline' | 'ghost' | 'teal' | 'coral' | 'danger'; disabled?: boolean; busy?: boolean; style?: ViewStyle }) {
  const k = KIND[kind];
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!disabled || !!busy }} onPress={onPress} disabled={disabled || busy}
      style={({ pressed }) => [s.btn, { backgroundColor: k.bg, borderColor: k.border }, (disabled || busy) && { opacity: 0.55 }, pressed && { opacity: 0.85 }, style]}>
      {busy ? <ActivityIndicator color={k.fg} /> : <Text style={[s.btnText, { color: k.fg }]}>{title}</Text>}
    </Pressable>
  );
}
const KIND = {
  primary: { bg: C.violet, fg: C.white, border: C.violet },
  outline: { bg: C.white, fg: C.violet, border: C.violet },
  ghost: { bg: C.surface2, fg: C.charcoal, border: C.surface2 },
  teal: { bg: C.teal, fg: C.white, border: C.teal },
  coral: { bg: C.coralDark, fg: C.white, border: C.coralDark },
  danger: { bg: C.dangerSoft, fg: C.danger, border: C.dangerSoft },
};

export const Card = ({ style, ...p }: ViewProps) => <View {...p} style={[s.card, style]} />;
export const Row = ({ style, ...p }: ViewProps) => <View {...p} style={[s.row, style]} />;

export function Badge({ text, tone = 'violet' }: { text: string; tone?: 'violet' | 'teal' | 'coral' | 'ok' | 'gray' }) {
  const t = { violet: [C.violetSoft, C.violetDark], teal: [C.tealSoft, C.teal], coral: [C.coral, C.charcoal], ok: [C.successSoft, '#166534'], gray: [C.surface2, '#4A4E55'] }[tone];
  return <View style={[s.badge, { backgroundColor: t[0] }]}><Text style={[s.badgeText, { color: t[1] }]}>{text}</Text></View>;
}

export function Screen({ children, scroll = true }: { children: React.ReactNode; scroll?: boolean }) {
  return (
    <SafeAreaView edges={['top']} style={s.screen}>
      {scroll ? <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">{children}</ScrollView> : <View style={[s.content, { flex: 1 }]}>{children}</View>}
    </SafeAreaView>
  );
}

export const Loading = () => <View style={s.center}><ActivityIndicator color={C.violet} size="large" /></View>;
export const ErrorBox = ({ text }: { text: string }) => <View style={s.error} accessibilityRole="alert"><Txt style={{ color: C.danger }}>{text}</Txt></View>;
export const InfoBox = ({ text }: { text: string }) => <View style={s.info}><Txt style={{ color: C.violetDark }} small>{text}</Txt></View>;

const s = StyleSheet.create({
  txt: { color: C.charcoal, fontSize: 15, lineHeight: 26, writingDirection: 'rtl' },
  h: { fontFamily: F.display, color: C.charcoal, writingDirection: 'rtl' },
  btn: { minHeight: 48, borderRadius: 12, borderWidth: 1.5, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontFamily: F.bold, fontSize: 15 },
  card: { backgroundColor: C.white, borderRadius: 16, borderWidth: 1, borderColor: C.border, padding: 16, gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  badge: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999 },
  badgeText: { fontFamily: F.bold, fontSize: 12 },
  screen: { flex: 1, backgroundColor: C.bg },
  content: { padding: 16, gap: 18, paddingBottom: 48 },
  center: { flex: 1, minHeight: 200, alignItems: 'center', justifyContent: 'center' },
  error: { backgroundColor: C.dangerSoft, borderRadius: 12, padding: 12 },
  info: { backgroundColor: C.violetSoft, borderRadius: 12, padding: 12 },
});
