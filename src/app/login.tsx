import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, s as ui } from '@/components/ui';
import { C } from '@/constants/theme';
import { useCustomer } from '@/context/customer';
import { api } from '@/lib/api';
import { digitsOf, mobileError } from '@/lib/validate';

export default function Login() {
  const { mobile, profile } = useCustomer();
  const insets = useSafeAreaInsets();
  const [digits, setDigits] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Already signed in? Skip straight to the right screen.
  if (mobile) return <Redirect href={profile ? '/' : '/details'} />;

  // Check the number, then ask for a one-time code and move to the OTP screen.
  const submit = async () => {
    const message = mobileError(digits);
    setError(message);
    if (message) return;
    setBusy(true);
    try {
      await api.requestOtp(digits);
      router.push('/otp');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={st.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={[st.body, { paddingTop: insets.top + 48, paddingBottom: insets.bottom + 32 }]} keyboardShouldPersistTaps="handled">
        <View style={st.column}>
          <Text style={st.eyebrow}>CUSTOMER</Text>
          <Text style={st.h1} accessibilityRole="header">Book a truck. Track every trip.</Text>
          <Text style={st.lead}>Tell us what needs to move and where. Your booking goes straight to our trip desk, and you can follow it from loading to delivery.</Text>

          <View style={st.card}>
            <Text style={st.cardLead}>Enter your mobile number. We will send a code to verify it.</Text>
            <Text style={ui.label}>Mobile number</Text>
            <View style={[st.phone, error ? { borderColor: C.err } : null]}>
              <Text style={st.code}>+91</Text>
              <TextInput
                accessibilityLabel="Mobile number"
                style={st.phoneInput}
                value={digits}
                onChangeText={(text) => {
                  setDigits(digitsOf(text));
                  setError('');
                }}
                keyboardType="number-pad"
                autoComplete="tel"
                maxLength={14}
                placeholder="10-digit number"
                placeholderTextColor="#8b96a5"
                returnKeyType="done"
                onSubmitEditing={submit}
              />
            </View>
            {error ? <Text style={ui.error} accessibilityLiveRegion="polite">{error}</Text> : null}
            <Button title={busy ? 'Please wait...' : 'Get code'} onPress={submit} disabled={busy} />
            <Text style={st.alt}>New customer? Use the same form. We will ask for your company details next.</Text>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const st = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.ink },
  body: { flexGrow: 1, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center' },
  column: { width: '100%', maxWidth: 460 },
  eyebrow: { color: C.accent, fontWeight: '700', letterSpacing: 2, fontSize: 13 },
  h1: { color: '#fff', fontSize: 38, lineHeight: 42, fontWeight: '800', marginTop: 10 },
  lead: { color: 'rgba(255,255,255,.85)', fontSize: 16, lineHeight: 23, marginTop: 12 },
  card: { backgroundColor: '#fff', borderRadius: 18, borderTopWidth: 4, borderTopColor: C.accent, padding: 22, gap: 10, marginTop: 32 },
  cardLead: { fontSize: 16, color: C.text, marginBottom: 4 },
  phone: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#c9d1dc', borderRadius: 10, minHeight: 52 },
  code: { paddingHorizontal: 14, fontSize: 17, fontWeight: '600', color: C.text, borderRightWidth: 1, borderRightColor: C.line },
  phoneInput: { flex: 1, minHeight: 52, paddingHorizontal: 12, fontSize: 18, color: C.text, letterSpacing: 1 },
  alt: { color: C.muted, fontSize: 13, lineHeight: 19, marginTop: 4 },
});
