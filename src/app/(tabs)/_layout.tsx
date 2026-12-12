import { Ionicons } from '@expo/vector-icons';
import { Redirect, Tabs } from 'expo-router';
import type { ComponentProps } from 'react';

import { isOpen } from '@/components/booking-card';
import { C } from '@/constants/theme';
import { useCustomer } from '@/context/customer';

type IconName = ComponentProps<typeof Ionicons>['name'];
function icon(name: IconName) {
  function TabIcon({ focused, size }: { focused: boolean; size: number }) {
    return <Ionicons name={name} color={focused ? C.accentDark : C.muted} size={size} />;
  }
  return TabIcon;
}

export default function TabsLayout() {
  const { mobile, profile, bookings } = useCustomer();
  if (!mobile) return <Redirect href="/login" />;
  // Until the company details are saved, that form is the only screen.
  if (!profile) return <Redirect href="/details" />;

  return (
    <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: C.accentDark, tabBarInactiveTintColor: C.muted, tabBarLabelStyle: { fontWeight: '600' } }}>
      <Tabs.Screen name="index" options={{ title: 'Bookings', tabBarIcon: icon('cube-outline'), tabBarBadge: bookings.filter(isOpen).length || undefined }} />
      <Tabs.Screen name="book" options={{ title: 'Book', tabBarIcon: icon('add-circle-outline') }} />
      <Tabs.Screen name="history" options={{ title: 'History', tabBarIcon: icon('time-outline') }} />
      <Tabs.Screen name="account" options={{ title: 'Account', tabBarIcon: icon('business-outline') }} />
    </Tabs>
  );
}
