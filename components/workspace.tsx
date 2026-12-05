"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { BriefcaseBusiness, Building2, ChevronRight, CircleHelp, Command, Globe2,
  LogOut, Mail, Phone, Plus, Search, ShieldCheck, UploadCloud } from "lucide-react";
import { signOut } from "@/app/actions";
import { createDemo } from "@/lib/demo";
import { formatDate, type Call, type Lookup, type Role } from "@/lib/model";
import { ImportPanel } from "./import-panel";
import { Records } from "./records";
import { Register } from "./register";
import { Availability, Brand, Decoration, EmptyState, StageBadge } from "./ui";

const nav = [
  { id: "lookup", name: "Company lookup", icon: Search },
  { id: "workspace", name: "My workspace", icon: BriefcaseBusiness },
  { id: "import", name: "Bulk import", icon: UploadCloud },
  { id: "admin", name: "Administration", icon: ShieldCheck },
] as const;
type Page = (typeof nav)[number]["id"];

const serverCall: Call = async (operation, payload = {}) => {
  const response = await fetch("/api/relay", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ operation, payload }),
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || "The request could not be completed.");
  return body.data;
};

function ResultTable({ records, query, loading, register }: {
  records: Lookup[]; query: string; loading: boolean; register: (name: string) => void;
}) {
  return <section className="lookup-results" aria-busy={loading} aria-label={query ? "Search results" : "Recent companies"}>
    <div className="results-heading">
      <div><h2>{query ? "Search results" : "Recent companies"}</h2>
        <p>{query ? (loading ? "Checking company availability…" : `${records.length}${records.length === 60 ? "+" : ""} ${records.length === 1 ? "match" : "matches"} for “${query}”`) : "Recently updated records across your workspace."}</p></div>
    </div>
    <div className="panel table-panel">
      {records.length ? <div className="table-scroll"><table className="lookup-table">
        <thead><tr><th>Company name</th><th>Availability</th><th>Current status</th><th>Last contacted</th></tr></thead>
        <tbody>{records.map((record, index) => <tr key={`${record.company_name}-${index}`}>
          <td data-label="Company name"><div className="company-cell"><span className="company-icon" data-icon={index % 5}>
            <Building2 size={17} strokeWidth={1.9} /></span><strong>{record.company_name}</strong></div></td>
          <td data-label="Availability"><Availability available={record.available} /></td>
          <td data-label="Current status"><StageBadge status={record.status} /></td>
          <td data-label="Last contacted" className="date-cell">{formatDate(record.last_contacted)}</td>
        </tr>)}</tbody>
      </table></div> : <div>
        <EmptyState search title={loading ? "Searching…" : query ? "No matching companies" : "No companies yet"}
          text={loading ? "" : query ? "Double-check the spelling or try a different identifier before registering." : "Registered companies will appear here."} />
        {!loading && <div className="empty-action"><button className="button secondary" onClick={() => register("")}><Plus size={17} /> New registration</button></div>}
      </div>}
    </div>
    <div className="privacy-line"><ShieldCheck size={17} /><span>Shared lookups show availability, status and the last contact date.</span></div>
  </section>;
}

export function Workspace({ role, email, initial, demo = false, initialError = "" }: {
  role: Role; email: string; initial: Lookup[]; demo?: boolean; initialError?: string;
}) {
  const [sandbox] = useState(() => demo ? createDemo() : null);
  const call = sandbox?.call ?? serverCall;
  const [page, setPage] = useState<Page>("lookup");
  const [query, setQuery] = useState("");
  const [submitted, setSubmitted] = useState("");
  const [records, setRecords] = useState(sandbox?.recent ?? initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError);
  const [toast, setToast] = useState("");
  const [registration, setRegistration] = useState<string | null>(null);
  const [workspaceRevision, setWorkspaceRevision] = useState(0);
  const formInput = useRef<HTMLInputElement>(null);
  const request = useRef(0);

  const refresh = useCallback(async (value: string) => {
    const version = ++request.current;
    setBusy(true);
    setError("");
    try {
      const results = await call<Lookup[]>("search", { query: value });
      if (version === request.current) { setRecords(results); setSubmitted(value); }
    } catch (error) {
      if (version === request.current) setError((error as Error).message);
    } finally {
      if (version === request.current) setBusy(false);
    }
  }, [call]);

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (registration === null) {
          if (page === "lookup") formInput.current?.focus();
          else { setPage("lookup"); requestAnimationFrame(() => formInput.current?.focus()); }
        }
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [page, registration]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(""), 5200);
    return () => clearTimeout(id);
  }, [toast]);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void refresh(query.trim());
  }

  function switchPage(next: Page) {
    if (next === "lookup" && page !== next) void refresh(submitted);
    setPage(next);
  }

  const current = nav.find(({ id }) => id === page)!;
  const profileLabel = demo ? "Demo workspace" : email;
  return <div className="app-shell">
    <a className="skip-link" href="#main-content">Skip to content</a>
    <aside className="sidebar">
      <Brand />
      <nav aria-label="Workspace navigation">
        <p className="nav-caption">Workspace</p>
        {nav.filter(({ id }) => id !== "admin" || role === "admin").map(({ id, name, icon: Icon }) =>
          <button key={id} aria-current={page === id ? "page" : undefined} className={page === id ? "nav-item selected" : "nav-item"}
            onClick={() => switchPage(id)}><Icon size={19} strokeWidth={1.85} /><span>{name}</span>
            {page === id && <ChevronRight className="nav-chevron" size={16} />}</button>)}
      </nav>
      <div className="sidebar-footer">
        <div className="sidebar-tip"><CircleHelp size={17} /><div><strong>Outreach conflicts?</strong><small>Ask an administrator to review ownership.</small></div></div>
        <div className="profile"><span className="avatar">{demo ? "D" : (email[0] ?? "R").toUpperCase()}</span>
          <div><strong title={profileLabel}>{profileLabel}</strong><small>{demo ? "Sample data" : role === "admin" ? "Administrator" : "Team member"}</small></div>
          {demo ? <Link href="/" className="icon-button" aria-label="Back to sign-in" title="Back to sign-in"><LogOut size={17} /></Link>
            : <form action={signOut}><button className="icon-button" aria-label="Sign out" title="Sign out"><LogOut size={17} /></button></form>}
        </div>
      </div>
    </aside>
    <div className="min-w-0">
      <header className="topbar">
        <div className="breadcrumb"><current.icon size={18} /><span>{current.name}</span></div>
        <button className="button primary top-register" onClick={() => setRegistration("")}><Plus size={18} /> New registration</button>
      </header>
      <main id="main-content" className="main-content">
        {demo && <p className="demo-notice">Sample workspace · Changes reset when you reload.</p>}
        {page === "lookup" && <>
          <section className="hero">
            <Decoration />
            <div className="hero-content">
              <h1>Check before you contact.</h1>
              <p>Find out if a company is already being handled before you reach out.</p>
              <form className="hero-search" onSubmit={search} role="search">
                <Search size={22} strokeWidth={1.8} />
                <input ref={formInput} type="search" aria-label="Search by company, email, phone, or domain"
                  value={query} onChange={(event) => setQuery(event.target.value)} maxLength={512}
                  placeholder="Search company or contact…" />
                <kbd className="shortcut" title="Control or Command + K"><Command size={12} /> K</kbd>
                <button className="button primary" disabled={busy} type="submit">{busy ? "Checking…" : "Search"}</button>
              </form>
              <div className="search-types" aria-label="Supported search inputs">
                <span><Building2 size={15} /> Company name</span><span><Mail size={15} /> Email address</span>
                <span><Phone size={15} /> Phone number</span><span><Globe2 size={15} /> Website domain</span>
              </div>
            </div>
          </section>
          {error && <p className="notice error lookup-error" role="alert">{error} <button className="text-button" onClick={() => refresh(query.trim())}>Retry</button></p>}
          {submitted && <button className="text-button reset-search" onClick={() => { setQuery(""); void refresh(""); }}>Clear search</button>}
          <ResultTable records={records} query={submitted} loading={busy} register={setRegistration} />
        </>}
        {page === "workspace" && <Records key={workspaceRevision} admin={false} call={call} register={setRegistration} />}
        {page === "import" && <ImportPanel call={call} />}
        {page === "admin" && role === "admin" && <Records key={workspaceRevision} admin call={call} register={setRegistration} />}
      </main>
    </div>
    {registration !== null && <Register call={call} close={() => setRegistration(null)} company={registration}
      onSave={(message) => {
        setRegistration(null);
        setToast(message);
        if (page === "lookup") void refresh(submitted);
        else setWorkspaceRevision((current) => current + 1);
      }} />}
    {toast && <div className="toast" role="status"><ShieldCheck size={19} />{toast}</div>}
  </div>;
}
