import { router } from 'expo-router';
import { useState } from 'react';

import { Button, Card, Field, Msg, Screen, SearchSelect, Segments, type Message } from '@/components/ui';
import { useCustomer } from '@/context/customer';
import { api } from '@/lib/api';
import { dayOffset, fromIsoDate, nowLocal, toIsoDate, toTime24, typeDate, typeTime, type Half } from '@/lib/format';
import { STATE_OPTIONS, districtOptions } from '@/lib/india';
import { VEHICLE_TYPES, type VehicleType } from '@/lib/types';
import { check, hasErrors, type Errors, type RuleName } from '@/lib/validate';

type TruckChoice = VehicleType | 'ANY';
const TRUCKS: [TruckChoice, string][] = [['ANY', 'Any suitable truck'], ...(Object.entries(VEHICLE_TYPES) as [VehicleType, string][])];
const RULES: RuleName[] = ['from_state', 'from_district', 'from_city', 'from_line', 'to_state', 'to_district', 'to_city', 'to_line', 'goods', 'weight_t', 'pickup_date', 'pickup_time'];
const HALVES: [Half, string][] = [['AM', 'AM'], ['PM', 'PM']];

const blank = () => ({
  from_state: '', from_district: '', from_city: '', from_line: '',
  to_state: '', to_district: '', to_city: '', to_line: '',
  goods: '', weight_t: '',
  truck: 'ANY' as TruckChoice,
  pickup_date: fromIsoDate(dayOffset(1)), // tomorrow
  pickup_time: '10:00',
  half: 'AM' as Half,
  remarks: '',
});
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export default function Book() {
  const { refresh, setNotice } = useCustomer();
  const [form, setForm] = useState(blank);
  const [errors, setErrors] = useState<Errors>({});
  const [message, setMessage] = useState<Message>(null);
  const [busy, setBusy] = useState(false);

  const set = (patch: Partial<typeof form>) => {
    setForm({ ...form, ...patch });
    setMessage(null);
  };

  const submit = async () => {
    const found = check(form, RULES);
    const pickupDate = toIsoDate(form.pickup_date);
    const pickupTime = toTime24(form.pickup_time, form.half);
    if (!found.pickup_date && !found.pickup_time && `${pickupDate}T${pickupTime}` < nowLocal()) found.pickup_time = 'This time has already passed. Choose a later time.';
    if (!hasErrors(found) && form.from_state === form.to_state && form.from_district === form.to_district && same(form.from_city, form.to_city) && same(form.from_line, form.to_line))
      found.to_line = 'The pickup and delivery addresses are the same.';
    setErrors(found);
    if (hasErrors(found)) return setMessage({ text: 'Please fix the highlighted fields.', kind: 'error' });
    setBusy(true);
    try {
      const trip = await api.book({
        from: { state: form.from_state, district: form.from_district, city: form.from_city.trim(), line: form.from_line.trim() },
        to: { state: form.to_state, district: form.to_district, city: form.to_city.trim(), line: form.to_line.trim() },
        goods: form.goods.trim(),
        weight_t: Number(form.weight_t),
        vehicle_type: form.truck === 'ANY' ? null : form.truck,
        pickup_date: pickupDate,
        pickup_time: pickupTime,
        remarks: form.remarks.trim(),
      });
      await refresh();
      setForm(blank());
      setNotice({ text: `Booked: ${trip.trip_no}, ${trip.from} to ${trip.to}. Our trip desk will assign a truck and confirm the rate.`, kind: 'ok' });
      router.navigate('/');
    } catch (e) {
      setMessage({ text: (e as Error).message, kind: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen title="Book a trip" subtitle="Tell us what needs to move. Our trip desk assigns a truck and confirms the rate.">
      <Card title="Pickup">
        <SearchSelect label="Pickup state" options={STATE_OPTIONS} value={form.from_state} onChange={(from_state) => set({ from_state, from_district: '' })} error={errors.from_state} />
        <SearchSelect label="Pickup district" options={districtOptions(form.from_state)} value={form.from_district} onChange={(from_district) => set({ from_district })} error={errors.from_district} empty="Choose the state first." />
        <Field label="Pickup city or town" value={form.from_city} onChangeText={(from_city) => set({ from_city })} maxLength={100} placeholder="e.g. Chennai" error={errors.from_city} />
        <Field label="Pickup address" value={form.from_line} onChangeText={(from_line) => set({ from_line })} maxLength={200} placeholder="Building, street, area" error={errors.from_line} />
        <Field
          label="Pickup date"
          value={form.pickup_date}
          onChangeText={(text) => set({ pickup_date: typeDate(text) })}
          keyboardType="number-pad"
          maxLength={10}
          placeholder="DD/MM/YYYY"
          error={errors.pickup_date}
        />
        <Field
          label="Pickup time"
          value={form.pickup_time}
          onChangeText={(text) => set({ pickup_time: typeTime(text) })}
          keyboardType="number-pad"
          maxLength={5}
          placeholder="HH:MM"
          error={errors.pickup_time}
        />
        <Segments label="Morning or afternoon" options={HALVES} value={form.half} onChange={(half) => set({ half })} />
      </Card>

      <Card title="Delivery">
        <SearchSelect label="Delivery state" options={STATE_OPTIONS} value={form.to_state} onChange={(to_state) => set({ to_state, to_district: '' })} error={errors.to_state} />
        <SearchSelect label="Delivery district" options={districtOptions(form.to_state)} value={form.to_district} onChange={(to_district) => set({ to_district })} error={errors.to_district} empty="Choose the state first." />
        <Field label="Delivery city or town" value={form.to_city} onChangeText={(to_city) => set({ to_city })} maxLength={100} placeholder="e.g. Pune" error={errors.to_city} />
        <Field label="Delivery address" value={form.to_line} onChangeText={(to_line) => set({ to_line })} maxLength={200} placeholder="Building, street, area" error={errors.to_line} />
      </Card>

      <Card title="Load">
        <Field label="Goods to move" value={form.goods} onChangeText={(goods) => set({ goods })} maxLength={150} placeholder="e.g. Steel coils, 12 pallets" error={errors.goods} />
        <Field
          label="Weight (tonnes)"
          value={form.weight_t}
          onChangeText={(text) => set({ weight_t: text.replace(/[^\d.]/g, '') })}
          keyboardType="decimal-pad"
          maxLength={7}
          placeholder="e.g. 18"
          error={errors.weight_t}
        />
        <SearchSelect label="Truck needed" options={TRUCKS} value={form.truck} onChange={(truck) => set({ truck })} />
        <Field
          label="Notes for the trip desk"
          optional
          value={form.remarks}
          onChangeText={(remarks) => set({ remarks })}
          maxLength={300}
          placeholder="e.g. Loading only after 6 pm"
        />
      </Card>

      <Msg message={message} />
      <Button title={busy ? 'Booking...' : 'Book this trip'} onPress={submit} disabled={busy} />
    </Screen>
  );
}
