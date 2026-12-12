import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { BookingCard, isOpen } from '@/components/booking-card';
import { DocumentForm, DocumentItem, InvoiceItem } from '@/components/documents';
import { Card, Empty, Field, LinkButton, Screen, Segments } from '@/components/ui';
import { C, RADIUS } from '@/constants/theme';
import { useCustomer } from '@/context/customer';
import { rupees } from '@/lib/format';
import { DOC_TYPES, type Booking } from '@/lib/types';

type Section = 'trips' | 'invoices' | 'documents';
const SECTIONS: [Section, string][] = [['trips', 'Trips'], ['invoices', 'Invoices'], ['documents', 'Documents']];

type Filter = 'all' | 'active' | 'delivered' | 'cancelled';
const FILTERS: [Filter, string][] = [['all', 'All'], ['active', 'Active'], ['delivered', 'Delivered'], ['cancelled', 'Cancelled']];
const FILTER: Record<Filter, (b: Booking) => boolean> = {
  all: () => true,
  active: isOpen,
  delivered: (b) => b.status === 'DELIVERED',
  cancelled: (b) => b.status === 'CANCELLED',
};

/** Every trip ever booked, the invoices for them, and the papers that went with the goods. */
export default function History() {
  const { bookings, invoices, documents } = useCustomer();
  const [section, setSection] = useState<Section>('trips');
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);

  const q = query.trim().toLowerCase();
  const trips = bookings.filter(FILTER[filter]).filter((b) => !q || [b.trip_no, b.from, b.to, b.goods].some((text) => text.toLowerCase().includes(q)));
  const billed = invoices.reduce((total, i) => total + i.amount, 0);
  const unpaid = invoices.filter((i) => i.status === 'UNPAID').reduce((total, i) => total + i.amount, 0);
  const tripOf = (id: string) => bookings.find((b) => b.id === id);
  const docs = documents.filter((d) => {
    const trip = tripOf(d.booking_id);
    return !q || [DOC_TYPES[d.doc_type], d.doc_number, trip?.trip_no ?? '', trip?.from ?? '', trip?.to ?? ''].some((text) => text.toLowerCase().includes(q));
  });

  return (
    <Screen title="History" subtitle={`${bookings.length} ${bookings.length === 1 ? 'trip' : 'trips'} · ${invoices.length} ${invoices.length === 1 ? 'invoice' : 'invoices'} · ${documents.length} ${documents.length === 1 ? 'document' : 'documents'}`}>
      <Segments label="History sections" options={SECTIONS} value={section} onChange={setSection} />

      {section === 'trips' ? (
        <>
          <Field label="Search trips" value={query} onChangeText={setQuery} placeholder="Trip number, city or goods" autoCorrect={false} returnKeyType="search" />
          <Segments label="Show trips" options={FILTERS} value={filter} onChange={setFilter} />
          <Card title={`${trips.length} ${trips.length === 1 ? 'trip' : 'trips'}`}>
            {trips.length === 0 ? (
              <Empty text={bookings.length === 0 ? 'No trips yet. Your bookings will be listed here.' : 'No trips match.'} />
            ) : (
              trips.map((b) => <BookingCard key={b.id} booking={b} />)
            )}
          </Card>
        </>
      ) : null}

      {section === 'invoices' ? (
        <>
          <View style={st.stats}>
            <View style={st.stat}>
              <Text style={st.statValue}>{rupees(billed)}</Text>
              <Text style={st.statLabel}>Billed</Text>
            </View>
            <View style={st.stat}>
              <Text style={st.statValue}>{rupees(unpaid)}</Text>
              <Text style={st.statLabel}>To pay</Text>
            </View>
          </View>
          <Card title="Freight invoices">
            {invoices.length === 0 ? (
              <Empty text="No invoices yet. GlobeExpress raises an invoice after a trip is delivered, and it will be listed here." />
            ) : (
              invoices.map((i) => <InvoiceItem key={i.id} invoice={i} showTrip />)
            )}
          </Card>
        </>
      ) : null}

      {section === 'documents' ? (
        <>
          <Field label="Search documents" value={query} onChangeText={setQuery} placeholder="Document, number, trip or city" autoCorrect={false} returnKeyType="search" />
          <Card title="Goods documents" right={<LinkButton title={adding ? 'Close' : 'Add a document'} onPress={() => setAdding(!adding)} />}>
            {adding ? <DocumentForm onDone={() => setAdding(false)} /> : null}
            {docs.length === 0 ? (
              <Empty text={documents.length === 0 ? 'No documents yet. Add the e-way bill, LR, packing slip and other papers for your trips.' : 'No documents match.'} />
            ) : (
              docs.map((d) => <DocumentItem key={d.id} doc={d} showTrip />)
            )}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}

const st = StyleSheet.create({
  stats: { flexDirection: 'row', gap: 10 },
  stat: { flex: 1, backgroundColor: '#fff', borderRadius: RADIUS, borderWidth: 1, borderColor: C.line, padding: 12 },
  statValue: { fontSize: 22, fontWeight: '800', color: C.text },
  statLabel: { fontSize: 12, color: C.muted, marginTop: 2 },
});
