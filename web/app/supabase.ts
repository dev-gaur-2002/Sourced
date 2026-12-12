import { createClient } from "@supabase/supabase-js";

// Supabase is used only for accounts (email and password). The session lives in the browser, and every
// API call carries its access token.
export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
);

export async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession(); // refreshes an expired access token first
  return { authorization: `Bearer ${data.session?.access_token ?? ""}` };
}

/** fetch for /api/*, as the logged-in user. */
export async function api(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(path, { ...init, headers: { ...(init.headers as Record<string, string>), ...(await authHeaders()) } });
}
