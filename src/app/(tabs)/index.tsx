import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { BookingCard, isMoving, isOpen, isWaiting } from '@/components/booking-card';
import { Button, Card, Empty, Msg, Screen } from '@/components/ui';
import { C, RADIUS } from '@/constants/theme';
import { useCustomer } from '@/context/customer';

export default function Bookings() {
  const { profile, bookings, notice } = useCustomer();
  if (!profile) return null;

  const open = bookings.filter(isOpen);
  const closed = bookings.filter((b) => !isOpen(b));
  const stats: [string, number][] = [
    ['Bookings', bookings.length],
    ['Waiting for a truck', bookings.filter(isWaiting).length],
    ['On the way', bookings.filter(isMoving).length],
    ['Delivered', bookings.filter((b) => b.status === 'DELIVERED').length],
  ];

  return (
    <Screen title="My bookings" subtitle={`${profile.party_name} · ${profile.party_code}`}>
      <View style={st.stats}>
        {stats.map(([label, value]) => (
          <View key={label} style={st.stat}>
            <Text style={st.statValue}>{value}</Text>
            <Text style={st.statLabel}>{label}</Text>
          </View>
        ))}
      </View>

      <Msg message={notice} />
      <Button title="Book a trip" onPress={() => router.navigate('/book')} />

      <Card title="Current trips">
        {open.length === 0 ? (
          <Empty text={bookings.length === 0 ? 'No bookings yet. Book your first trip.' : 'No trips in progress.'} />
        ) : (
          open.map((b) => <BookingCard key={b.id} booking={b} />)
        )}
      </Card>

      {closed.length > 0 ? (
        <Card title="Past trips">
          {closed.map((b) => <BookingCard key={b.id} booking={b} />)}
        </Card>
      ) : null}
    </Screen>
  );
}

const st = StyleSheet.create({
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stat: { flexGrow: 1, flexBasis: '45%', backgroundColor: '#fff', borderRadius: RADIUS, borderWidth: 1, borderColor: C.line, padding: 12 },
  statValue: { fontSize: 22, fontWeight: '800', color: C.text },
  statLabel: { fontSize: 12, color: C.muted, marginTop: 2 },
});
