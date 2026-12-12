export const VEHICLE_TYPES = {
  TRUCK: 'Truck',
  TRAILER: 'Tractor-trailer',
  CONTAINER: 'Container carrier',
  MINI_TRUCK: 'Mini truck',
  TEMPO: 'Tempo',
  VAN: 'Van',
} as const;
export type VehicleType = keyof typeof VEHICLE_TYPES;

export const TRIP_FLOW = ['PLANNED', 'LOADING', 'IN_TRANSIT', 'UNLOADING', 'DELIVERED'] as const;
export type TripStatus = (typeof TRIP_FLOW)[number] | 'CANCELLED';

/** The customer's company, the same fields as the website's "Company details" form. */
export type Customer = {
  id: string;
  party_code: string;
  mobile_number: string;
  party_name: string;
  contact_person: string;
  city: string;
  email: string | null;
  tax_number: string | null;
};

export type CustomerInput = {
  party_name: string;
  contact_person: string;
  city: string;
  email: string;
  tax_number: string;
};

/** One booked trip. The truck, driver and freight are filled in by the trip desk. */
export type Booking = {
  id: string;
  customer_id: string;
  trip_no: string;
  /** Pickup date, YYYY-MM-DD. */
  date: string;
  status: TripStatus;
  from: string;
  from_line: string;
  to: string;
  to_line: string;
  goods: string;
  weight_t: number;
  truck_needed: VehicleType | null;
  remarks: string | null;
  freight: number;
  vehicle_number: string | null;
  transporter_name: string | null;
  driver_name: string | null;
  delivered_at: string | null;
};

export type BookingInput = {
  from: { city: string; line: string };
  to: { city: string; line: string };
  goods: string;
  weight_t: number;
  vehicle_type: VehicleType | null;
  /** YYYY-MM-DD */
  pickup_date: string;
  remarks: string;
};
