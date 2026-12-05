"use client";

import { useActionState } from "react";
import { ArrowRight } from "lucide-react";
import { signIn } from "@/app/actions";

export function LoginForm() {
  const [error, action, pending] = useActionState(signIn, "");
  return <form className="login-form" action={action}>
    <label>Work email<input name="email" type="email" autoComplete="username" maxLength={254} required /></label>
    <label>Password<input name="password" type="password" autoComplete="current-password" maxLength={1024} required /></label>
    {error && <p className="notice error" role="alert">{error}</p>}
    <button className="button primary" disabled={pending}>{pending ? "Signing in…" : "Sign in"} <ArrowRight size={17} /></button>
  </form>;
}
