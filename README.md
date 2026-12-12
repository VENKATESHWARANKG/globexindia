# GlobeExpress Customer

The Customer mobile app for GlobeExpress, built with React Native (Expo SDK 58, Expo Router, TypeScript). It mirrors the customer portal of the website and shares its look and structure with the Truck Captain app in `../captain`.

## Run it

```bash
npm start          # then scan the QR code with Expo Go, or press a / i / w
npm run android    # Android emulator or connected phone
npm run ios        # iOS simulator (Mac with Xcode)
npm run web        # in the browser
npm run typecheck  # TypeScript check
```

## What is in the app

- **Sign in** with a mobile number, then a 6-digit OTP screen. Demo only: no SMS is sent yet, the code is made on the phone and shown on the OTP screen (see `requestOtp` in `src/lib/api.ts`).
- **Company details**: asked once on first sign-in (company, contact person, city, optional email and GSTIN).
- **My bookings**: totals, current trips with a five-step tracker (Booked, Loading, In transit, Unloading, Delivered), past trips, and cancel until loading starts.
- **Book a trip**: pickup and delivery city and address, pickup date and time, goods, weight, truck needed, notes for the trip desk.
- **History**: every trip (search, and filter by active, delivered or cancelled), freight invoices, and goods documents.
- **Trip details**: addresses, load, timeline, the trip's goods documents (e-way bill, LR, packing slip, goods invoice, delivery challan, proof of delivery) and its invoice. Documents are details only (type, number, date, note): no file is uploaded yet.
- **Account**: edit company details, sign out.

## Data

There is no backend yet. Everything is saved on the phone with AsyncStorage and nothing is sent anywhere, so a booking stays "Booked, waiting for a truck" until the app is connected to the GlobeExpress server, where the trip desk assigns a truck and confirms the rate. Invoices are raised by the office, so the Invoices list stays empty until then too.

All data access goes through `src/lib/api.ts`. To connect a backend, replace the functions on `api` there; the screens only call those.

## Layout

```
src/app/            screens (Expo Router): login, otp, details, trip/[id], (tabs)/
src/components/     shared UI, company details fields, booking card, documents
src/context/        app state loaded from the api
src/lib/            api, types, validation, formatting
src/constants/      colours
```
