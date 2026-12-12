import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { routeText } from '@/components/booking-card';
import { Button, Field, LinkButton, Msg, SearchSelect, s, type Message } from '@/components/ui';
import { C } from '@/constants/theme';
import { useCustomer } from '@/context/customer';
import { api } from '@/lib/api';
import { day, dayOffset, fromIsoDate, rupees, toIsoDate, typeDate } from '@/lib/format';
import { DOC_TYPES, type DocType, type GoodsDocument, type Invoice } from '@/lib/types';
import { check, hasErrors, type Errors, type RuleName } from '@/lib/validate';

const TYPES = Object.entries(DOC_TYPES) as [DocType, string][];
const RULES: RuleName[] = ['doc_trip', 'doc_type', 'doc_number', 'doc_date'];

const blank = (bookingId: string) => ({
  doc_trip: bookingId,
  doc_type: '' as DocType | '',
  doc_number: '',
  doc_date: fromIsoDate(dayOffset(0)), // today
  note: '',
});

/**
 * Adds the details of a goods document (e-way bill, LR, packing slip...) to a
 * trip. Give `bookingId` to fix the trip; without it the customer chooses one.
 */
export function DocumentForm({ bookingId, onDone }: { bookingId?: string; onDone: () => void }) {
  const { bookings, refresh } = useCustomer();
  const [form, setForm] = useState(() => blank(bookingId ?? ''));
  const [errors, setErrors] = useState<Errors>({});
  const [message, setMessage] = useState<Message>(null);
  const [busy, setBusy] = useState(false);

  const set = (patch: Partial<typeof form>) => {
    setForm({ ...form, ...patch });
    setMessage(null);
  };
  const trips = bookings.map((b) => [b.id, `${b.trip_no} · ${routeText(b)}`] as const);

  const save = async () => {
    const found = check(form, RULES);
    setErrors(found);
    if (hasErrors(found) || !form.doc_type) return setMessage({ text: 'Please fix the highlighted fields.', kind: 'error' });
    setBusy(true);
    try {
      await api.addDocument({
        booking_id: form.doc_trip,
        doc_type: form.doc_type,
        doc_number: form.doc_number.trim().toUpperCase(),
        doc_date: toIsoDate(form.doc_date),
        note: form.note.trim() || null,
      });
      await refresh();
      onDone();
    } catch (e) {
      setMessage({ text: (e as Error).message, kind: 'error' });
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 12, paddingBottom: 4 }}>
      {bookingId ? null : (
        <SearchSelect label="Trip" options={trips} value={form.doc_trip} onChange={(doc_trip) => set({ doc_trip })} error={errors.doc_trip} empty="Book a trip first, then add its documents." />
      )}
      <SearchSelect label="Document" options={TYPES} value={form.doc_type} onChange={(doc_type) => set({ doc_type })} error={errors.doc_type} />
      <Field
        label="Document number"
        value={form.doc_number}
        onChangeText={(doc_number) => set({ doc_number })}
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={40}
        placeholder="e.g. 3312 4567 8901"
        error={errors.doc_number}
      />
      <Field
        label="Document date"
        value={form.doc_date}
        onChangeText={(text) => set({ doc_date: typeDate(text) })}
        keyboardType="number-pad"
        maxLength={10}
        placeholder="DD/MM/YYYY"
        error={errors.doc_date}
      />
      <Field label="Note" optional value={form.note} onChangeText={(note) => set({ note })} maxLength={150} placeholder="e.g. 12 pallets, valid till 15 Dec" />
      <Msg message={message} />
      <Button title={busy ? 'Saving...' : 'Save document'} kind="dark" onPress={save} disabled={busy} />
    </View>
  );
}

/** One saved document. `showTrip` adds the trip it belongs to. */
export function DocumentItem({ doc, showTrip }: { doc: GoodsDocument; showTrip?: boolean }) {
  const { bookings, refresh } = useCustomer();
  const trip = showTrip ? bookings.find((b) => b.id === doc.booking_id) : undefined;
  const remove = async () => {
    await api.deleteDocument(doc.id);
    await refresh();
  };
  return (
    <View style={s.item}>
      <View style={s.between}>
        <Text style={s.itemTitle}>{DOC_TYPES[doc.doc_type]}</Text>
        <LinkButton title="Delete" label={`Delete ${DOC_TYPES[doc.doc_type]} ${doc.doc_number}`} onPress={remove} danger />
      </View>
      <Text style={st.line}>No. {doc.doc_number} · {day(doc.doc_date)}</Text>
      {trip ? <Text style={s.muted}>{trip.trip_no} · {routeText(trip)}</Text> : null}
      {doc.note ? <Text style={s.muted}>{doc.note}</Text> : null}
    </View>
  );
}

/** One freight invoice. `showTrip` adds the trip it bills. */
export function InvoiceItem({ invoice, showTrip }: { invoice: Invoice; showTrip?: boolean }) {
  const { bookings } = useCustomer();
  const trip = showTrip ? bookings.find((b) => b.id === invoice.booking_id) : undefined;
  const paid = invoice.status === 'PAID';
  return (
    <View style={s.item}>
      <View style={s.between}>
        <Text style={s.itemTitle}>{invoice.invoice_no}</Text>
        <Text style={s.itemTitle}>{rupees(invoice.amount)}</Text>
      </View>
      <Text style={st.line}>
        {day(invoice.invoice_date)} · {paid ? 'Paid' : invoice.due_date ? `Due ${day(invoice.due_date)}` : 'Unpaid'}
      </Text>
      {trip ? <Text style={s.muted}>{trip.trip_no} · {routeText(trip)}</Text> : null}
    </View>
  );
}

const st = StyleSheet.create({
  line: { fontSize: 14, fontWeight: '500', color: C.text },
});
