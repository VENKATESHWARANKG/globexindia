import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';

import type { Message } from '@/components/ui';
import { api } from '@/lib/api';
import type { Booking, Customer } from '@/lib/types';

type Data = {
  /** False until the saved data has been read from the phone. */
  ready: boolean;
  mobile: string | null;
  profile: Customer | null;
  bookings: Booking[];
};
type Value = Data & {
  refresh: () => Promise<void>;
  /** A one-line result ("Booked: ...") shown at the top of My bookings. */
  notice: Message;
  setNotice: (notice: Message) => void;
};

const EMPTY: Data = { ready: false, mobile: null, profile: null, bookings: [] };
const CustomerContext = createContext<Value>({ ...EMPTY, refresh: async () => {}, notice: null, setNotice: () => {} });

/** Reads the signed-in customer and their bookings from the api. */
async function read(): Promise<Data> {
  const mobile = await api.mobile();
  const profile = mobile ? await api.me() : null;
  const bookings = profile ? await api.bookings() : [];
  return { ready: true, mobile, profile, bookings };
}

/** Everything the screens show, reloaded with refresh() after each change. */
export function CustomerProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Data>(EMPTY);
  const [notice, setNotice] = useState<Message>(null);

  const refresh = useCallback(async () => setData(await read()), []);

  useEffect(() => {
    read().then(setData, () => setData({ ...EMPTY, ready: true }));
  }, []);

  const value = useMemo(() => ({ ...data, refresh, notice, setNotice }), [data, refresh, notice]);
  return <CustomerContext value={value}>{children}</CustomerContext>;
}

export const useCustomer = () => use(CustomerContext);
