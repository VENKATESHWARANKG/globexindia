// One Supabase client for the whole site, so the company portal, its finance
// pages and the quote form share a single sign-in.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./supabase-config.js";

/** True once js/supabase-config.js has the project URL and anon key. */
export const CONFIGURED = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

/**
 * The company portal uses Supabase when it is configured. The customer and
 * truck-captain portals stay on session-only data in this browser until they get
 * their own sign-in (phone OTP).
 */
export const ONLINE = CONFIGURED && /\/company\//.test(location.pathname);

let clientPromise = null;
/** The supabase-js client, loaded the first time it is needed. */
export function client() {
  if (!CONFIGURED) throw new Error("Supabase is not set up in js/supabase-config.js.");
  clientPromise ??= import("https://esm.sh/@supabase/supabase-js@2").then(({ createClient }) => createClient(SUPABASE_URL, SUPABASE_ANON_KEY));
  return clientPromise;
}

/** Plain-language message for a Supabase / PostgREST error. */
export function friendly(error) {
  switch (error?.code) {
    case "23505": return "Another record already has this value.";
    case "23503": return "This record is still used elsewhere, or it points at a record that no longer exists.";
    case "23502": return `A required field is empty${error.message?.match(/column "(\w+)"/) ? ` (${error.message.match(/column "(\w+)"/)[1]})` : ""}.`;
    case "23514": return "One of the values is not allowed here.";
    case "42501": return "You do not have permission to do this. Ask an admin.";
    case "PGRST116": return "That record no longer exists, or you cannot change it.";
    default: return error?.message ?? "Something went wrong. Please try again.";
  }
}

/** Awaits a supabase-js query and returns its data, or throws a readable error. */
export async function run(query) {
  const { data, error } = await query;
  if (error) throw new Error(friendly(error));
  return data;
}

/** Every row of a select, fetched 1000 at a time (the API's page size). */
export async function allRows(build) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const page = await run(build().range(from, from + 999));
    out.push(...page);
    if (page.length < 1000) return out;
  }
}
