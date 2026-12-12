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
  /** Pickup time, 24-hour HH:mm. Null on bookings made before the time was asked. */
  pickup_time: string | null;
  /** When it was booked and cancelled, YYYY-MM-DDTHH:mm. */
  booked_at: string | null;
  cancelled_at: string | null;
  status: TripStatus;
  /** Pickup city, then its address line, district and state. */
  from: string;
  from_line: string;
  from_district: string | null;
  from_state: string | null;
  /** Delivery city, then its address line, district and state. */
  to: string;
  to_line: string;
  to_district: string | null;
  to_state: string | null;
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

export type Place = { state: string; district: string; city: string; line: string };

export type BookingInput = {
  from: Place;
  to: Place;
  goods: string;
  weight_t: number;
  vehicle_type: VehicleType | null;
  /** YYYY-MM-DD */
  pickup_date: string;
  /** 24-hour HH:mm */
  pickup_time: string;
  remarks: string;
};

/** Papers that travel with the goods. */
export const DOC_TYPES = {
  EWAY_BILL: 'E-way bill',
  LR: 'LR (lorry receipt)',
  PACKING_SLIP: 'Packing slip',
  GOODS_INVOICE: 'Goods invoice',
  DELIVERY_CHALLAN: 'Delivery challan',
  POD: 'Proof of delivery',
  OTHER: 'Other document',
} as const;
export type DocType = keyof typeof DOC_TYPES;

/** The details of one goods document for a trip. No file is uploaded anywhere yet. */
export type GoodsDocument = {
  id: string;
  booking_id: string;
  doc_type: DocType;
  doc_number: string;
  /** YYYY-MM-DD */
  doc_date: string;
  note: string | null;
};
export type GoodsDocumentInput = Omit<GoodsDocument, 'id'>;

/** A freight invoice from GlobeExpress for a trip. Raised by the office, never by the app. */
export type Invoice = {
  id: string;
  booking_id: string;
  invoice_no: string;
  /** YYYY-MM-DD */
  invoice_date: string;
  due_date: string | null;
  amount: number;
  status: 'UNPAID' | 'PAID';
};
