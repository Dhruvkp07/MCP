"use server";

import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase";

export async function signIn(_: string, form: FormData): Promise<string> {
  const email = String(form.get("email") ?? "").trim();
  const password = String(form.get("password") ?? "");
  if (!email || !password || email.length > 254 || password.length > 1024) {
    return "Enter your work email and password.";
  }
  try {
    const supabase = await supabaseServer();
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return "Sign-in failed. Check your credentials and try again.";
    const profile = await supabase.rpc("relay", { operation: "profile" });
    if (profile.error || !profile.data?.role) {
      await supabase.auth.signOut({ scope: "local" });
      return "Your account needs active workspace access. Contact your administrator.";
    }
  } catch {
    return "The workspace is unavailable. Try again shortly.";
  }
  redirect("/");
}

export async function signOut() {
  const supabase = await supabaseServer();
  await supabase.auth.signOut({ scope: "local" });
  redirect("/");
}
