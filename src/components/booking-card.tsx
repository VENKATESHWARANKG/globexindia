import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button, LinkButton, Pill, Row, s, type Tone } from '@/components/ui';
import { C } from '@/constants/theme';
import { useCustomer } from '@/context/customer';
import { api } from '@/lib/api';
import { day, rupees, time12 } from '@/lib/format';
import { TRIP_FLOW, type Booking, type TripStatus } from '@/lib/types';

export const STATUS: Record<TripStatus, [string, Tone]> = {
  PLANNED: ['Booked', 'plain'],
  LOADING: ['Loading', 'warn'],
  IN_TRANSIT: ['In transit', 'live'],
  UNLOADING: ['Unloading', 'warn'],
  DELIVERED: ['Delivered', 'done'],
  CANCELLED: ['Cancelled', 'off'],
};

/** '13 Dec 2026, 10:30 AM' */
export const pickupText = (b: Booking) => [day(b.date), time12(b.pickup_time)].filter(Boolean).join(', ');
export const routeText = (b: Booking) => `${b.from} → ${b.to}`;
/** 'Building, street, City, District district, State' */
export const placeText = (line: string, city: string, district: string | null, state: string | null) =>
  [line, city, district && district !== city ? `${district} district` : null, state].filter(Boolean).join(', ');
export const openTrip = (id: string) => router.push({ pathname: '/trip/[id]', params: { id } });

export const isOpen = (b: Booking) => b.status !== 'DELIVERED' && b.status !== 'CANCELLED';
export const isWaiting = (b: Booking) => b.status === 'PLANNED' && !b.vehicle_number && !b.transporter_name;
export const isMoving = (b: Booking) => b.status === 'LOADING' || b.status === 'IN_TRANSIT' || b.status === 'UNLOADING';

/** The five steps from booked to delivered, with the ones reached filled in. */
export function Track({ status }: { status: TripStatus }) {
  const reached = TRIP_FLOW.indexOf(status as (typeof TRIP_FLOW)[number]);
  return (
    <View style={st.track} accessible accessibilityLabel={`Status: ${STATUS[status][0]}, step ${reached + 1} of ${TRIP_FLOW.length}`}>
      {TRIP_FLOW.map((step, i) => (
        <View key={step} style={st.step}>
          <View style={st.rail}>
            <View style={[st.line, i === 0 && st.hidden, i <= reached && st.lineOn]} />
            <View style={[st.dot, i < reached && st.dotDone, i === reached && st.dotNow]} />
            <View style={[st.line, i === TRIP_FLOW.length - 1 && st.hidden, i < reached && st.lineOn]} />
          </View>
          <Text style={[st.stepText, i < reached && st.stepDone, i === reached && st.stepNow]} numberOfLines={1} adjustsFontSizeToFit>
            {STATUS[step][0]}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** One booking: route, details, progress, and a cancel action until loading starts. */
export function BookingCard({ booking: b }: { booking: Booking }) {
  const { refresh, setNotice } = useCustomer();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [label, tone] = STATUS[b.status];
  const truck = b.vehicle_number ? [b.vehicle_number, b.transporter_name].filter(Boolean).join(' · ') : b.status === 'PLANNED' ? 'Waiting for a truck' : '-';

  const cancel = async () => {
    setBusy(true);
    setError('');
    try {
      await api.cancel(b.id);
      setNotice({ text: `Booking ${b.trip_no} cancelled.`, kind: 'ok' });
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  };

  return (
    <View style={[s.item, b.status === 'CANCELLED' && st.cancelled]}>
      <View style={s.between}>
        <Text style={st.meta}>{b.trip_no} · Pickup {pickupText(b)}</Text>
        <Pill text={label} tone={tone} />
      </View>
      <Text style={st.route}>{routeText(b)}</Text>
      <Row label="Goods" value={`${b.goods} · ${b.weight_t} t`} />
      <Row label="Truck" value={truck} />
      <Row label="Freight" value={b.freight ? rupees(b.freight) : 'To be confirmed'} />
      {b.driver_name ? <Row label="Driver" value={b.driver_name} /> : null}
      {b.delivered_at ? <Row label="Delivered" value={day(b.delivered_at)} /> : null}
      {b.status !== 'CANCELLED' ? <Track status={b.status} /> : null}
      {b.status === 'PLANNED' ? (
        confirming ? (
          <View style={st.confirm}>
            <Text style={st.confirmText}>Cancel booking {b.trip_no}, {b.from} to {b.to}?</Text>
            <View style={st.confirmButtons}>
              <Button title={busy ? 'Cancelling...' : 'Yes, cancel it'} kind="dark" small onPress={cancel} disabled={busy} />
              <Button title="Keep booking" kind="ghost" small onPress={() => setConfirming(false)} disabled={busy} />
            </View>
          </View>
        ) : (
          <View style={s.between}>
            <LinkButton title="Details and documents" label={`Details and documents for ${b.trip_no}`} onPress={() => openTrip(b.id)} />
            <LinkButton title="Cancel booking" label={`Cancel booking ${b.trip_no}`} onPress={() => setConfirming(true)} danger />
          </View>
        )
      ) : (
        <LinkButton title="Details and documents" label={`Details and documents for ${b.trip_no}`} onPress={() => openTrip(b.id)} />
      )}
      {error ? <Text style={s.error}>{error}</Text> : null}
    </View>
  );
}

const st = StyleSheet.create({
  cancelled: { opacity: 0.6 },
  meta: { fontSize: 12, fontWeight: '600', color: C.muted, flexShrink: 1 },
  route: { fontSize: 20, fontWeight: '800', color: C.text },
  track: { flexDirection: 'row', marginTop: 6 },
  step: { flex: 1, alignItems: 'center', gap: 6 },
  rail: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch' },
  line: { flex: 1, height: 2, backgroundColor: C.line },
  lineOn: { backgroundColor: C.accent },
  hidden: { opacity: 0 },
  dot: { width: 14, height: 14, borderRadius: 7, backgroundColor: '#fff', borderWidth: 2, borderColor: '#cfd6df' },
  dotDone: { backgroundColor: C.accent, borderColor: C.accent },
  dotNow: { borderColor: C.accent, borderWidth: 4 },
  stepText: { fontSize: 11, color: C.muted, textAlign: 'center' },
  stepDone: { color: '#3a4656' },
  stepNow: { color: C.text, fontWeight: '700' },
  confirm: { backgroundColor: C.tint, borderRadius: 10, padding: 12, gap: 10 },
  confirmText: { fontSize: 14, color: C.text, fontWeight: '500' },
  confirmButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
});
