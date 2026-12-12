// Supabase project for the whole site: the company portal and its finance
// pages, the customer portal, the truck captain portal and the website's quote
// form.
//
// Leave both empty to keep the data in this browser tab for the current session
// only (each tab then has its own data and nothing is shared between people).
//
// To use a Supabase project:
//   1. In the Supabase SQL editor, run in order (000 only on a new, empty project):
//        supabase/migrations/000_business_schema.sql
//        supabase/migrations/001_quote_request.sql
//        supabase/migrations/002_portal.sql
//        supabase/migrations/003_finance.sql
//        supabase/migrations/004_customer_captain.sql
//   2. Staff: add the first admin (see the top of 002_portal.sql): a row in
//      app_user, and a user with the same email under Authentication > Users.
//      Keep "Confirm email" switched ON for the Email provider, so nobody can
//      sign themselves up with a staff email.
//   3. Customers and captains: under Authentication > Sign In / Providers,
//      switch the Phone provider ON and "Enable phone confirmations" OFF. They
//      then sign in with a mobile number and a password and no SMS is sent (the
//      number is not verified). See the top of 004_customer_captain.sql.
//   4. Paste the Project URL and the anon public key from
//      Project Settings > API below. The anon key is meant to be public: staff
//      tables only open to active users on the portal's Users page, and
//      customers and captains only reach their own records through the cust_*
//      and cap_* database functions.
export const SUPABASE_URL = "";
export const SUPABASE_ANON_KEY = "";
