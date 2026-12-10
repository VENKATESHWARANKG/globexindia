// Supabase project for the company portal (and the website's quote form).
//
// Leave both empty to keep the data in this browser for the current session only.
// To use your Supabase project (the one with the business schema):
//   1. In the Supabase SQL editor, run in order:
//        supabase/migrations/001_quote_request.sql
//        supabase/migrations/002_portal.sql
//        supabase/migrations/003_finance.sql
//   2. Add the first admin (see the top of 002_portal.sql): a row in app_user,
//      and a user with the same email under Authentication > Users.
//   3. Paste the Project URL and the anon public key from
//      Project Settings > API below. The anon key is meant to be public: the
//      tables only open to users signed in with Supabase Auth who are also
//      active users on the portal's Users page.
// The customer and truck-captain portals keep session-only browser data for now.
export const SUPABASE_URL = "";
export const SUPABASE_ANON_KEY = "";
