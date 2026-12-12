import { Redirect, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, LinkButton, s as ui } from '@/components/ui';
import { C } from '@/constants/theme';
import { useCustomer } from '@/context/customer';
import { api, OTP_LENGTH } from '@/lib/api';
import { formatMobile } from '@/lib/format';

/** Second sign-in step: the customer types the code sent to their mobile number. */
export default function Otp() {
  const { mobile, profile, refresh } = useCustomer();
  const insets = useSafeAreaInsets();
  const [pending, setPending] = useState(() => api.pendingOtp());
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  // Tick once a second for the "Resend code in 0:25" countdown.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Signed in (the code was right)? Go to the right screen.
  if (mobile) return <Redirect href={profile ? '/' : '/details'} />;
  // Opened without asking for a code first, for example after a page reload.
  if (!pending) return <Redirect href="/login" />;

  const wait = Math.max(0, Math.ceil((pending.resendAt - now) / 1000));

  const verify = async (value: string) => {
    if (value.length !== OTP_LENGTH) return setError(`Enter the ${OTP_LENGTH}-digit code.`);
    setError('');
    setBusy(true);
    try {
      await api.verifyOtp(value);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
      setCode('');
      setBusy(false);
    }
  };

  const resend = async () => {
    setError('');
    setCode('');
    try {
      setPending(await api.requestOtp(pending.mobile));
      setNow(Date.now());
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <KeyboardAvoidingView style={st.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={[st.body, { paddingTop: insets.top + 48, paddingBottom: insets.bottom + 32 }]} keyboardShouldPersistTaps="handled">
        <View style={st.column}>
          <Text style={st.eyebrow}>CUSTOMER</Text>
          <Text style={st.h1} accessibilityRole="header">Verify your number.</Text>
          <Text style={st.lead}>Enter the {OTP_LENGTH}-digit code for {formatMobile(pending.mobile)}.</Text>

          <View style={st.card}>
            {pending.demoCode ? (
              <Text style={st.demo}>
                Demo mode: no SMS is sent yet. Your code is <Text style={st.demoCode}>{pending.demoCode}</Text>
              </Text>
            ) : null}
            <Text style={ui.label}>Verification code</Text>
            <TextInput
              accessibilityLabel="Verification code"
              style={[st.code, error ? { borderColor: C.err } : null]}
              value={code}
              onChangeText={(text) => {
                const digits = text.replace(/\D/g, '').slice(0, OTP_LENGTH);
                setCode(digits);
                setError('');
                // Typed or pasted the whole code: no need to press the button.
                if (digits.length === OTP_LENGTH && !busy) verify(digits);
              }}
              keyboardType="number-pad"
              textContentType="oneTimeCode"
              autoComplete={Platform.OS === 'android' ? 'sms-otp' : 'one-time-code'}
              maxLength={OTP_LENGTH}
              autoFocus
              editable={!busy}
              placeholder={'•'.repeat(OTP_LENGTH)}
              placeholderTextColor="#b6bfcb"
              returnKeyType="done"
              onSubmitEditing={() => verify(code)}
            />
            {error ? <Text style={ui.error} accessibilityLiveRegion="polite">{error}</Text> : null}
            <Button title={busy ? 'Checking...' : 'Verify'} onPress={() => verify(code)} disabled={busy} />
            <View style={st.links}>
              {wait > 0 ? (
                <Text style={ui.muted}>Resend code in 0:{String(wait).padStart(2, '0')}</Text>
              ) : (
                <LinkButton title="Resend code" onPress={resend} />
              )}
              <LinkButton title="Change number" onPress={() => (router.canGoBack() ? router.back() : router.replace('/login'))} />
            </View>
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
  demo: { backgroundColor: '#fff4e8', borderRadius: 10, padding: 12, color: C.warn, fontSize: 14, lineHeight: 20, marginBottom: 4 },
  demoCode: { fontWeight: '800', letterSpacing: 2 },
  code: { minHeight: 56, borderWidth: 1, borderColor: '#c9d1dc', borderRadius: 10, paddingHorizontal: 12, fontSize: 26, fontWeight: '700', color: C.text, letterSpacing: 10, textAlign: 'center' },
  links: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginTop: 4, minHeight: 32 },
});
