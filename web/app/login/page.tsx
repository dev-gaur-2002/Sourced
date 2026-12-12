"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { supabase } from "../supabase";

// Supabase's error codes, as messages that say what to do next.
const MESSAGES: Record<string, string> = {
  invalid_credentials: "Invalid email or password. New here? Create an account first.",
  user_already_exists: "An account with this email already exists. Log in instead.",
  email_not_confirmed: "Confirm your email first: open the link we sent you, then log in.",
  over_request_rate_limit: "Too many attempts. Wait a minute and try again.",
};

export default function Login() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const signup = mode === "signup";

  async function submit(e: React.SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    const form = new FormData(e.currentTarget);
    const credentials = { email: String(form.get("email")).trim(), password: String(form.get("password")) };
    const { data, error } = signup
      ? await supabase.auth.signUp(credentials)
      : await supabase.auth.signInWithPassword(credentials);
    if (data.session) return router.replace("/");
    if (error)
      setError(
        error.name === "AuthRetryableFetchError"
          ? "Can't reach the server. Check your connection and try again."
          : (MESSAGES[error.code ?? ""] ?? error.message),
      );
    else setNotice("Check your email: open the link we sent you to confirm your account, then log in.");
    setBusy(false);
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-6">
      <h1 className="text-2xl font-semibold tracking-tight">Sourced</h1>
      <p className="mt-1 text-sm text-stone-600">Answers from your documents, with the source for every one.</p>

      <form onSubmit={submit} className="mt-8 space-y-4">
        <h2 className="text-lg font-medium">{signup ? "Create your account" : "Log in"}</h2>
        <label className="block">
          <span className="text-sm font-medium">Email</span>
          <input
            name="email"
            type="email"
            required
            autoComplete="email"
            className="mt-1 block w-full rounded-md border border-stone-300 bg-white px-3 py-2 focus:border-stone-900 focus:outline-none"
          />
        </label>
        <label className="block">
          <span className="text-sm font-medium">Password</span>
          <input
            name="password"
            type="password"
            required
            minLength={signup ? 8 : undefined}
            autoComplete={signup ? "new-password" : "current-password"}
            className="mt-1 block w-full rounded-md border border-stone-300 bg-white px-3 py-2 focus:border-stone-900 focus:outline-none"
          />
          {signup && <span className="mt-1 block text-xs text-stone-500">At least 8 characters.</span>}
        </label>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="text-sm text-stone-700">
            {notice}
          </p>
        )}
        <button
          disabled={busy}
          className="w-full rounded-md bg-stone-900 px-3 py-2 font-medium text-white hover:bg-stone-700 disabled:opacity-60"
        >
          {busy ? "Please wait…" : signup ? "Create account" : "Log in"}
        </button>
      </form>

      <p className="mt-6 text-sm text-stone-600">
        {signup ? "Already have an account?" : "New to Sourced?"}{" "}
        <button
          type="button"
          onClick={() => {
            setMode(signup ? "login" : "signup");
            setError("");
            setNotice("");
          }}
          className="font-medium text-stone-900 underline underline-offset-2"
        >
          {signup ? "Log in" : "Create an account"}
        </button>
      </p>
    </main>
  );
}
