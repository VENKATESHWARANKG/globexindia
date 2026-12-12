import { Redirect } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { COMPANY_RULES, CompanyFields, companyForm, companyValues } from '@/components/company-fields';
import { Button, Card, LinkButton, Msg, Screen, type Message } from '@/components/ui';
import { C, RADIUS } from '@/constants/theme';
import { useCustomer } from '@/context/customer';
import { api } from '@/lib/api';
import { check, hasErrors, type Errors } from '@/lib/validate';

const STEPS = ['Your company details', 'Book your first trip', 'Track it to delivery'];

/** First sign-in: who we are moving goods for. Asked once, before anything else. */
export default function Details() {
  const { mobile, profile, refresh } = useCustomer();
  const [form, setForm] = useState(() => companyForm(null));
  const [errors, setErrors] = useState<Errors>({});
  const [message, setMessage] = useState<Message>(null);
  const [busy, setBusy] = useState(false);

  if (!mobile) return <Redirect href="/login" />;
  // Details saved: straight on to the first booking.
  if (profile) return <Redirect href="/book" />;

  const save = async () => {
    const found = check(form, COMPANY_RULES);
    setErrors(found);
    if (hasErrors(found)) return setMessage({ text: 'Please fix the highlighted fields.', kind: 'error' });
    setBusy(true);
    try {
      await api.saveDetails(companyValues(form));
      await refresh();
    } catch (e) {
      setMessage({ text: (e as Error).message, kind: 'error' });
      setBusy(false);
    }
  };
  const signOut = async () => {
    await api.signOut();
    await refresh();
  };

  return (
    <Screen title="Welcome to GlobeExpress" subtitle="Tell us who you are. It takes a minute, and you only do it once.">
      <View style={st.steps}>
        {STEPS.map((text, i) => (
          <View key={text} style={[st.step, i === 0 && st.stepNow]}>
            <View style={[st.badge, i === 0 && st.badgeNow]}>
              <Text style={st.badgeText}>{i + 1}</Text>
            </View>
            <Text style={[st.stepText, i === 0 && st.stepTextNow]}>{text}</Text>
          </View>
        ))}
      </View>

      <Card title="Company details">
        <CompanyFields
          mobile={mobile}
          value={form}
          errors={errors}
          onChange={(patch) => {
            setForm({ ...form, ...patch });
            setMessage(null);
          }}
        />
        <Msg message={message} />
        <Button title={busy ? 'Saving...' : 'Save and continue'} onPress={save} disabled={busy} />
      </Card>

      <View style={st.out}>
        <LinkButton title="Use a different number" onPress={signOut} />
      </View>
    </Screen>
  );
}

const st = StyleSheet.create({
  steps: { gap: 8 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, borderRadius: RADIUS, paddingVertical: 10, paddingHorizontal: 12 },
  stepNow: { borderColor: C.accent },
  badge: { width: 28, height: 28, borderRadius: 14, backgroundColor: C.tint, alignItems: 'center', justifyContent: 'center' },
  badgeNow: { backgroundColor: C.accent },
  badgeText: { fontSize: 14, fontWeight: '700', color: '#14100a' },
  stepText: { fontSize: 14, color: C.muted },
  stepTextNow: { color: C.text, fontWeight: '700' },
  out: { alignItems: 'center' },
});
