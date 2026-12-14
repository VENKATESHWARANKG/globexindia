// One Supabase client for the whole site, so the company portal, its finance
// pages and the quote form share a single sign-in.
//
// SWITCHED OFF: every Supabase call below is commented out, so the whole site
// keeps its data in this browser (localStorage). To go back to Supabase, uncomment the code below, delete the two
// constants under this note, and uncomment the "API call switched off" blocks in
// company-store.js, finance-store.js, customer-api.js, trucker-api.js and
// quote-form.js.
export const CONFIGURED = false;
export const ONLINE = false;

// import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./supabase-config.js";
//
// /** True once js/supabase-config.js has the project URL and anon key. */
// export const CONFIGURED = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
//
// /**
//  * True on the company portal when Supabase is configured: staff sign in with
//  * an email and read the tables directly. The customer and truck-captain
//  * portals also use Supabase when it is configured (see CONFIGURED), but with a
//  * mobile-number sign-in and only through the cust_* and cap_* functions.
//  */
// export const ONLINE = CONFIGURED && /\/company\//.test(location.pathname);
//
// let clientPromise = null;
// /** The supabase-js client, loaded the first time it is needed. */
// export function client() {
//   if (!CONFIGURED) throw new Error("Supabase is not set up in js/supabase-config.js.");
//   clientPromise ??= import("https://esm.sh/@supabase/supabase-js@2").then(({ createClient }) => createClient(SUPABASE_URL, SUPABASE_ANON_KEY));
//   return clientPromise;
// }
//
// /** Plain-language message for a Supabase / PostgREST error. */
// export function friendly(error) {
//   switch (error?.code) {
//     case "23505": return "Another record already has this value.";
//     case "23503": return "This record is still used elsewhere, or it points at a record that no longer exists.";
//     case "23502": return `A required field is empty${error.message?.match(/column "(\w+)"/) ? ` (${error.message.match(/column "(\w+)"/)[1]})` : ""}.`;
//     case "23514": return "One of the values is not allowed here.";
//     case "42501": return "You do not have permission to do this. Ask an admin.";
//     case "PGRST116": return "That record no longer exists, or you cannot change it.";
//     default: return error?.message ?? "Something went wrong. Please try again.";
//   }
// }
//
// /** Awaits a supabase-js query and returns its data, or throws a readable error. */
// export async function run(query) {
//   const { data, error } = await query;
//   if (error) throw new Error(friendly(error));
//   return data;
// }
//
// /** Every row of a select, fetched 1000 at a time (the API's page size). */
// export async function allRows(build) {
//   const out = [];
//   for (let from = 0; ; from += 1000) {
//     const page = await run(build().range(from, from + 999));
//     out.push(...page);
//     if (page.length < 1000) return out;
//   }
// }
//
// /** Calls a database function and returns its result, or throws a readable error. */
// export async function rpc(name, args) {
//   const sb = await client();
//   return run(sb.rpc(name, args));
// }
//
// /**
//  * Sign-in for customers and truck captains: Supabase Auth with the mobile
//  * number as the phone and a password. No SMS is sent, so the number is not
//  * verified (Supabase: phone provider on, phone confirmation off).
//  */
// const phoneOf = (mobile) => `+91${mobile}`;
// const authProblem = (error, signingUp) => {
//   const text = `${error?.code ?? ""} ${error?.message ?? ""}`.toLowerCase();
//   if (/invalid.*credentials/.test(text)) return "The mobile number or password is wrong. New here? Choose Create an account.";
//   if (/already (registered|exists)|user_already_exists|phone_exists/.test(text)) return "This number already has an account. Sign in instead.";
//   if (/weak|password should/.test(text)) return "Choose a stronger password: at least 8 characters.";
//   if (/provider|signups? (are |is )?(not allowed|disabled)|not enabled/.test(text)) return "Sign-in is not switched on yet. Please contact the office.";
//   if (/rate|too many/.test(text)) return "Too many tries. Please wait a minute and try again.";
//   if (/fetch|network/.test(text)) return "We could not reach the server. Check your connection and try again.";
//   return signingUp ? "We could not create your account. Please try again or contact the office." : "We could not sign you in. Please try again.";
// };
// export const mobileAuth = {
//   /** The signed-in 10-digit mobile number, or null (also null for a staff email sign-in). */
//   async mobile() {
//     const sb = await client();
//     const { data } = await sb.auth.getSession();
//     const digits = (data.session?.user?.phone ?? "").replace(/\D/g, "").slice(-10);
//     return /^[6-9]\d{9}$/.test(digits) ? digits : null;
//   },
//   async signIn(mobile, password) {
//     const sb = await client();
//     const { error } = await sb.auth.signInWithPassword({ phone: phoneOf(mobile), password });
//     if (error) {
//       console.error(error);
//       throw new Error(authProblem(error, false));
//     }
//   },
//   async signUp(mobile, password) {
//     const sb = await client();
//     const { data, error } = await sb.auth.signUp({ phone: phoneOf(mobile), password });
//     if (error) {
//       console.error(error);
//       throw new Error(authProblem(error, true));
//     }
//     // No session means Supabase is waiting for an SMS code: phone confirmation is still on.
//     if (!data.session) throw new Error("Your account could not be opened yet. Please contact the office.");
//   },
//   async signOut() {
//     const sb = await client();
//     await sb.auth.signOut();
//   },
// };
