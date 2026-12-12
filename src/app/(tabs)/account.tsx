import { useState } from 'react';

import { COMPANY_RULES, CompanyFields, companyForm, companyValues } from '@/components/company-fields';
import { Button, Card, Msg, Row, Screen, type Message } from '@/components/ui';
import { useCustomer } from '@/context/customer';
import { api } from '@/lib/api';
import { formatMobile } from '@/lib/format';
import { check, hasErrors, type Errors } from '@/lib/validate';

export default function Account() {
  const { mobile, profile, bookings, refresh, setNotice } = useCustomer();
  const [form, setForm] = useState(() => companyForm(profile));
  const [errors, setErrors] = useState<Errors>({});
  const [message, setMessage] = useState<Message>(null);
  if (!profile || !mobile) return null;

  const save = async () => {
    const found = check(form, COMPANY_RULES);
    setErrors(found);
    if (hasErrors(found)) return setMessage({ text: 'Please fix the highlighted fields.', kind: 'error' });
    try {
      await api.saveDetails(companyValues(form));
      await refresh();
      setMessage({ text: 'Details saved.', kind: 'ok' });
    } catch (e) {
      setMessage({ text: (e as Error).message, kind: 'error' });
    }
  };
  const signOut = async () => {
    await api.signOut();
    setNotice(null);
    await refresh();
  };

  return (
    <Screen title="Account" subtitle={formatMobile(mobile)}>
      <Card title="Company details">
        <Row label="Customer code" value={profile.party_code} />
        <Row label="Bookings so far" value={String(bookings.length)} />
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
        <Button title="Save details" kind="dark" onPress={save} />
      </Card>

      <Button title="Sign out" kind="ghost" onPress={signOut} />
    </Screen>
  );
}
