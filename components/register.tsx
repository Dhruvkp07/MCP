"use client";

import { useState, type FormEvent } from "react";
import { Building2, UserRound } from "lucide-react";
import { accepted, resultMessage, type Call, type Result } from "@/lib/model";
import { Modal } from "./ui";

export function Register({ call, close, onSave, company }: {
  call: Call; close: () => void; onSave: (message: string) => void; company: string;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError("");
    try {
      const { result } = await call<Result>("register", fields);
      if (accepted.has(result)) onSave(resultMessage(result));
      else setError(resultMessage(result));
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return <Modal title="New registration" description="Register a company before starting outreach." close={close}>
    <form onSubmit={submit} className="modal-form">
      <div className="form-section"><Building2 size={17} />Company details</div>
      <label>Company name<input name="company_name" required minLength={2} maxLength={160} defaultValue={company} placeholder="e.g. Acme Studios" /></label>
      <label>Website domain <span className="optional">Optional</span><input name="domain" maxLength={512} placeholder="e.g. acmestudios.com" /></label>
      <div className="form-section form-section-rule"><UserRound size={17} />Contact details <span className="optional">Optional</span></div>
      <label>Contact name<input name="contact_name" maxLength={160} placeholder="Full name" /></label>
      <div className="form-grid">
        <label>Email address<input name="email" type="email" maxLength={254} placeholder="name@company.com" /></label>
        <label>Phone number<input name="phone" type="tel" maxLength={50} placeholder="+1 555 123 4567" /></label>
      </div>
      {error && <p className="notice error" role="alert">{error}</p>}
      <div className="modal-footer"><button type="button" className="button secondary" onClick={close}>Cancel</button>
        <button className="button primary" disabled={busy}>{busy ? "Checking and registering…" : "Register company"}</button></div>
    </form>
  </Modal>;
}
