import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';

import { C } from '@/constants/theme';
import { CustomerProvider, useCustomer } from '@/context/customer';

// Keep the native splash screen (set up in app.json) on screen until the
// matching <Splash /> below is drawn, then fade from one to the other.
SplashScreen.preventAutoHideAsync().catch(() => {});
SplashScreen.setOptions({ fade: true, duration: 400 });

/**
 * How long the splash stays up on every launch. The saved sign-in is read from
 * the phone in a few milliseconds, so without this the splash is gone before
 * anyone can see it.
 */
const SPLASH_MIN_MS = 1500;

/**
 * The same look as the native splash screen, shown on every launch. It is also
 * the only splash on the web build and in Expo Go, which shows its own loading
 * screen instead of the native one.
 */
function Splash() {
  return (
    <View style={st.splash} accessibilityLabel="GlobeExpress Customer is loading">
      <Image source={require('@/assets/images/splash-icon.png')} style={st.mark} />
      <Text style={st.name}>
        GLOBE<Text style={st.accent}>EXPRESS</Text>
      </Text>
      <Text style={st.tag}>CUSTOMER</Text>
      <ActivityIndicator color={C.accent} style={st.spinner} />
    </View>
  );
}

function Screens() {
  const { ready } = useCustomer();
  const [shownLongEnough, setShownLongEnough] = useState(false);
  useEffect(() => {
    // <Splash /> is on screen now, so the native one can fade into it.
    SplashScreen.hide();
    const timer = setTimeout(() => setShownLongEnough(true), SPLASH_MIN_MS);
    return () => clearTimeout(timer);
  }, []);
  // Wait for the saved sign-in before any screen decides where to send the customer.
  if (!ready || !shownLongEnough) return <Splash />;
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.tint } }} />;
}

export default function RootLayout() {
  return (
    <CustomerProvider>
      <StatusBar style="light" />
      <Screens />
    </CustomerProvider>
  );
}

const st = StyleSheet.create({
  splash: { flex: 1, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center' },
  mark: { width: 280, height: 280 },
  name: { color: '#fff', fontSize: 30, fontWeight: '800', letterSpacing: 1, marginTop: -28 },
  accent: { color: C.accent },
  tag: { color: 'rgba(255,255,255,.7)', fontSize: 13, fontWeight: '600', letterSpacing: 3, marginTop: 8 },
  spinner: { marginTop: 28 },
});
