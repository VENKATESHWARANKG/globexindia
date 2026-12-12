import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { STATUS, Track, pickupText, placeText, routeText } from '@/components/booking-card';
import { DocumentForm, DocumentItem, InvoiceItem } from '@/components/documents';
import { Card, Empty, LinkButton, Pill, Row, Screen } from '@/components/ui';
import { C } from '@/constants/theme';
import { useCustomer } from '@/context/customer';
import { dayTime, rupees } from '@/lib/format';
import { VEHICLE_TYPES } from '@/lib/types';

/** One trip in full: route, load, what happened when, its goods documents and its invoice. */
export default function TripDetails() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { mobile, profile, bookings, documents, invoices } = useCustomer();
  const [adding, setAdding] = useState(false);

  if (!mobile) return <Redirect href="/login" />;
  if (!profile) return <Redirect href="/details" />;

  const back = () => (router.canGoBack() ? router.back() : router.replace('/history'));
  const b = bookings.find((x) => x.id === id);
  if (!b) {
    return (
      <Screen title="Trip" onBack={back}>
        <Card>
          <Empty text="This trip was not found." />
        </Card>
      </Screen>
    );
  }

  const [label, tone] = STATUS[b.status];
  const docs = documents.filter((d) => d.booking_id === b.id);
  const bills = invoices.filter((i) => i.booking_id === b.id);
  const truck = b.vehicle_number ? [b.vehicle_number, b.transporter_name].filter(Boolean).join(' · ') : b.status === 'PLANNED' ? 'Waiting for a truck' : '-';
  const events: [string, string][] = [
    ...(b.booked_at ? [['Booked', dayTime(b.booked_at)] as [string, string]] : []),
    ['Pickup planned', pickupText(b)],
    ...(b.delivered_at ? [['Delivered', dayTime(b.delivered_at)] as [string, string]] : []),
    ...(b.cancelled_at ? [['Cancelled', dayTime(b.cancelled_at)] as [string, string]] : []),
  ];

  return (
    <Screen title={routeText(b)} subtitle={b.trip_no} onBack={back}>
      <Card title="Trip" right={<Pill text={label} tone={tone} />}>
        <Text style={st.place}>Pickup</Text>
        <Text style={st.address}>{placeText(b.from_line, b.from, b.from_district, b.from_state)}</Text>
        <Text style={st.place}>Delivery</Text>
        <Text style={st.address}>{placeText(b.to_line, b.to, b.to_district, b.to_state)}</Text>
        {b.status !== 'CANCELLED' ? <Track status={b.status} /> : null}
      </Card>

      <Card title="Load">
        <Row label="Goods" value={b.goods} />
        <Row label="Weight" value={`${b.weight_t} t`} />
        <Row label="Truck needed" value={b.truck_needed ? VEHICLE_TYPES[b.truck_needed] : 'Any suitable truck'} />
        <Row label="Truck" value={truck} />
        {b.driver_name ? <Row label="Driver" value={b.driver_name} /> : null}
        <Row label="Freight" value={b.freight ? rupees(b.freight) : 'To be confirmed'} />
        {b.remarks ? <Row label="Notes" value={b.remarks} /> : null}
      </Card>

      <Card title="Timeline">
        {events.map(([name, when]) => <Row key={name} label={name} value={when} />)}
      </Card>

      <Card title="Goods documents" right={<LinkButton title={adding ? 'Close' : 'Add a document'} onPress={() => setAdding(!adding)} />}>
        {adding ? <DocumentForm bookingId={b.id} onDone={() => setAdding(false)} /> : null}
        {docs.length === 0 ? <Empty text="No documents yet. Add the e-way bill, LR, packing slip and other papers for this trip." /> : docs.map((d) => <DocumentItem key={d.id} doc={d} />)}
      </Card>

      <Card title="Invoice">
        {bills.length === 0 ? <Empty text="No invoice yet. GlobeExpress raises it after the trip is delivered." /> : bills.map((i) => <InvoiceItem key={i.id} invoice={i} />)}
      </Card>
    </Screen>
  );
}

const st = StyleSheet.create({
  place: { fontSize: 12, fontWeight: '700', color: C.muted, letterSpacing: 0.5, textTransform: 'uppercase' },
  address: { fontSize: 16, color: C.text, fontWeight: '500', marginTop: -8 },
});
