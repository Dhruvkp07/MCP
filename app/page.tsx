import Link from "next/link";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { signOut } from "./actions";
import { LoginForm } from "@/components/login-form";
import { Brand, Decoration } from "@/components/ui";
import { Workspace } from "@/components/workspace";
import { supabaseConfig, supabaseServer } from "@/lib/supabase";
import type { Lookup, Role } from "@/lib/model";

export const dynamic = "force-dynamic";

export default async function Home() {
  const configured = Boolean(supabaseConfig());
  let blocked = false;
  let unavailable = false;
  let workspace: { email: string; role: Role; initial: Lookup[]; initialError: string } | null = null;
  if (configured) {
    try {
      const supabase = await supabaseServer();
      const { data } = await supabase.auth.getClaims();
      if (data?.claims?.sub) {
        const profile = await supabase.rpc("relay", { operation: "profile" });
        const role = profile.data?.role;
        if (role === "admin" || role === "member") {
          const recent = await supabase.rpc("relay", { operation: "search", payload: { query: "" } });
          workspace = { email: String(data.claims.email ?? "Your account"), role, initial: (recent.data ?? []) as Lookup[],
            initialError: recent.error ? "Could not load recent companies." : "" };
        } else if (profile.error) unavailable = true;
        else blocked = true;
      }
    } catch {
      unavailable = true;
    }
  }
  if (workspace) return <Workspace {...workspace} />;
  return <main className="login-shell">
    <section className="login-side">
      <Brand />
      <div className="login-content">
        <h1>Sign in to Relay</h1>
        <p>Use your internal account to check company availability and coordinate outreach.</p>
        {unavailable && <p className="notice error">Could not connect to the workspace. Refresh to retry.</p>}
        {blocked ? <>
          <p className="notice error">Your account needs active workspace access. Contact your administrator.</p>
          <form action={signOut}><button className="button secondary">Sign out</button></form>
        </> : configured ? <LoginForm /> : <>
          <p className="notice">Connect Supabase to enable workspace sign-in.</p>
          <Link className="button primary" href="/demo">Open sample workspace <ArrowRight size={18} /></Link>
        </>}
      </div>
      <div className="login-footer"><ShieldCheck size={18} /> Internal team access</div>
    </section>
    <div className="login-art"><Decoration /><div>
      <h2>Check before you contact.</h2><p>One place to verify company availability and avoid overlapping outreach.</p>
    </div></div>
  </main>;
}
