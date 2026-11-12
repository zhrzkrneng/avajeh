import Tabs from 'expo-router/js-tabs';
import { C, F } from '@/lib/theme';

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: C.violet, tabBarInactiveTintColor: C.gray, tabBarLabelStyle: { fontFamily: F.bold, fontSize: 12 }, tabBarStyle: { height: 64, paddingBottom: 8, paddingTop: 6 }, tabBarIconStyle: { display: 'none' } }}>
      <Tabs.Screen name="index" options={{ title: 'خانه', tabBarAccessibilityLabel: 'خانه' }} />
      <Tabs.Screen name="search" options={{ title: 'جستجو' }} />
      <Tabs.Screen name="library" options={{ title: 'کتابخانه' }} />
      <Tabs.Screen name="account" options={{ title: 'حساب' }} />
    </Tabs>
  );
}
