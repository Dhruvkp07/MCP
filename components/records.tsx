"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Building2, ChevronDown, Clock3, Mail, Plus, Search, UsersRound } from "lucide-react";
import { accepted, formatDate, formatTimestamp, resultMessage, statuses, type Call, type Company, type Contact, type Operation, type Result, type TeamMember } from "@/lib/model";
import { EmptyState, StageBadge } from "./ui";

function SaveForm({ call, operation, fixed, children, label, saved }: {
  call: Call; operation: Operation; fixed?: object; children: ReactNode; label: string; saved: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; error: boolean }>();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setPending(true);
    setFeedback(undefined);
    try {
      const { result } = await call<Result>(operation, { ...fields, ...fixed });
      const error = !accepted.has(result);
      setFeedback({ message: resultMessage(result), error });
      if (!error) saved();
    } catch (error) {
      setFeedback({ message: (error as Error).message, error: true });
    } finally {
      setPending(false);
    }
  }

  return <form className="record-form" onSubmit={submit}>
    {children}
    <div className="record-form-footer">
      <button className="button secondary" disabled={pending}>{pending ? "Saving…" : label}</button>
      {feedback && <p className={feedback.error ? "inline-error" : "inline-success"} role={feedback.error ? "alert" : "status"}>
        {feedback.message}
      </p>}
    </div>
  </form>;
}

function EditContact({ company, contact, call, admin, saved }: {
  company: string; contact: Contact; call: Call; admin: boolean; saved: () => void;
}) {
  return <details className="contact-detail">
    <summary><Mail size={16} /><span>{contact.name || contact.email || contact.phone}</span><ChevronDown size={16} className="chevron" /></summary>
    <SaveForm call={call} operation={admin ? "correct" : "edit_contact"}
      fixed={{ id: company, contact_id: contact.id }} label="Save contact" saved={saved}>
      <label>Contact name<input name="name" maxLength={160} defaultValue={contact.name ?? ""} /></label>
      <div className="form-grid">
        <label>Email address<input name="email" type="email" maxLength={254} defaultValue={contact.email ?? ""} /></label>
        <label>Phone number<input name="phone" type="tel" maxLength={50} defaultValue={contact.phone ?? ""} /></label>
      </div>
    </SaveForm>
  </details>;
}

function RecordCard({ record, call, admin, members, saved, register }: {
  record: Company; call: Call; admin: boolean; members: TeamMember[]; saved: () => void;
  register: (company: string) => void;
}) {
  return <details className="panel record-card">
    <summary className="record-summary">
      <span className="company-icon"><Building2 size={18} /></span>
      <span className="record-name"><strong>{record.name}</strong><small>{record.domain || "Company record"}</small></span>
      <StageBadge status={record.status} />
      <ChevronDown className="chevron" size={18} />
    </summary>
    <div className="record-content">
      <div className="record-meta"><span>Registered <strong>{formatDate(record.created_at)}</strong></span>
        <span>Last contacted <strong>{formatDate(record.last_contacted)}</strong></span></div>
      <div className="record-grid">
        <div>
          <h3>Company status</h3>
          <SaveForm call={call} operation="status" fixed={{ id: record.id }} saved={saved} label="Update status">
            <label>Status<select aria-label="Company status" name="status" defaultValue={record.status} key={record.status}>
              {(record.status === "Available" ? ["Available"] : statuses).map((status) => <option key={status}>{status}</option>)}
            </select></label>
            <label className="checkbox"><input type="checkbox" name="outreach" value="true" disabled={record.status === "Available"} /> Record outreach now</label>
            <p className="help-copy">Setting the status to Available releases the company for another teammate to claim.</p>
          </SaveForm>
        </div>
        <div>
          <div className="split-heading"><h3>Contacts</h3>{!admin && <button className="text-button" onClick={() => register(record.name)}><Plus size={15} /> Add contact</button>}</div>
          {record.contacts.length === 0 && <p className="help-copy">No contact details on this record.</p>}
          {record.contacts.map((contact) => <EditContact key={contact.id} company={record.id} contact={contact} call={call} admin={admin} saved={saved} />)}
        </div>
      </div>
      {admin && <div className="record-grid">
        <div>
          <h3>Correct company details</h3>
          <SaveForm call={call} operation="correct" fixed={{ id: record.id }} saved={saved} label="Save company">
            <label>Company name<input name="name" defaultValue={record.name} maxLength={160} required /></label>
            <label>Website domain<input name="domain" defaultValue={record.domain ?? ""} maxLength={512} /></label>
          </SaveForm>
        </div>
        <div>
          <h3>Resolve ownership</h3>
          <SaveForm call={call} operation="transfer" fixed={{ id: record.id }} saved={saved} label="Update ownership">
            <label>Assigned owner<select aria-label="Assigned owner" name="owner_id" key={record.owner_id ?? ""} defaultValue={record.owner_id ?? ""}>
              <option value="">Release company</option>
              {members.filter((member) => member.active || member.id === record.owner_id).map((member) =>
                <option key={member.id} value={member.id} disabled={!member.active}>{member.email}{member.active ? "" : " (inactive)"}</option>)}
            </select></label>
          </SaveForm>
        </div>
      </div>}
      <div className="history">
        <h3><Clock3 size={16} /> Record history</h3>
        <ol>{record.history.map((entry) => <li key={entry.id}>
          <span>{entry.event}<small>{entry.previous_status && entry.previous_status !== entry.status ? `${entry.previous_status} → ` : ""}{entry.status}</small></span>
          <time dateTime={entry.occurred_at}>{formatTimestamp(entry.occurred_at)}</time>
        </li>)}</ol>
      </div>
    </div>
  </details>;
}

function MemberManager({ members, call, saved }: { members: TeamMember[]; call: Call; saved: () => void }) {
  return <>
    <div className="panel member-panel">
      <h2>Manage workspace access</h2>
      <p className="help-copy">Use the email of a user already provisioned in Supabase Authentication.</p>
      <SaveForm call={call} operation="member" label="Save access" saved={saved}>
        <div className="member-fields">
          <label>Work email<input name="email" type="email" required maxLength={254} /></label>
          <label>Role<select aria-label="Role" name="role"><option value="member">Member</option><option value="admin">Administrator</option></select></label>
          <label>Access<select aria-label="Access" name="active"><option value="true">Active</option><option value="false">Disabled</option></select></label>
        </div>
      </SaveForm>
    </div>
    <div className="panel table-panel"><div className="panel-heading"><h2>Workspace users</h2></div>
      <div className="table-scroll"><table><thead><tr><th>Work email</th><th>Role</th><th>Access</th></tr></thead>
        <tbody>{members.map((member) => <tr key={member.id}>
          <td className="company-cell">{member.email}</td><td>{member.role === "admin" ? "Administrator" : "Member"}</td>
          <td><span className={member.active ? "availability available" : "stage-badge"}>{member.active ? "Active" : "Disabled"}</span></td>
        </tr>)}</tbody>
      </table></div>
    </div>
  </>;
}

export function Records({ admin, call, register }: {
  admin: boolean; call: Call; register: (name: string) => void;
}) {
  const [records, setRecords] = useState<Company[]>([]);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [tab, setTab] = useState<"records" | "members">("records");
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [revision, setRevision] = useState(0);
  const requestKey = JSON.stringify([query, page, revision, tab, admin]);
  const [loadedKey, setLoadedKey] = useState("");
  const [error, setError] = useState("");
  const saved = () => setRevision((value) => value + 1);

  useEffect(() => {
    let active = true;
    Promise.all([
      tab === "records" ? call<Company[]>(admin ? "admin_records" : "workspace", { query, page }) : Promise.resolve([]),
      admin ? call<TeamMember[]>("members") : Promise.resolve([]),
    ]).then(([records, members]) => {
      if (!active) return;
      setRecords(records);
      setMembers(members);
      setError("");
    }).catch((error: Error) => { if (active) setError(error.message); })
      .finally(() => { if (active) setLoadedKey(requestKey); });
    return () => { active = false; };
  }, [admin, call, page, query, requestKey, tab]);

  const pending = loadedKey !== requestKey;
  return <section className="section-page">
    <div className="page-heading"><div>
      <h1>{admin ? "Administration" : "My workspace"}</h1>
      <p>{admin ? "Manage workspace access, correct records and resolve ownership." : "Manage the companies and contacts assigned to you."}</p>
    </div></div>
    {admin && <div className="tabs" aria-label="Administration sections">
      <button className={tab === "records" ? "tab active" : "tab"} onClick={() => setTab("records")}><Building2 size={16} /> Records</button>
      <button className={tab === "members" ? "tab active" : "tab"} onClick={() => setTab("members")}><UsersRound size={16} /> Users</button>
    </div>}
    {error && !pending && <p className="notice error" role="alert">{error} <button className="text-button" onClick={saved}>Retry</button></p>}
    {tab === "members" && !error && (!pending || members.length > 0) && <MemberManager members={members} call={call} saved={saved} />}
    {tab === "records" && <>
      <form className="record-search" onSubmit={(event) => { event.preventDefault(); setPage(0); setQuery(input.trim()); }}>
        <div className="filter-input"><Search size={17} /><input aria-label="Filter company records" placeholder="Filter company records" value={input}
          onChange={(event) => setInput(event.target.value)} maxLength={160} /></div>
        <button className="button secondary">Filter</button>
      </form>
      <div className="record-list" aria-busy={pending}>
        {records.slice(0, 25).map((record) => <RecordCard key={record.id} record={record} call={call} admin={admin} members={members} saved={saved} register={register} />)}
        {records.length === 0 && !error && <div className="panel">
          <EmptyState title={pending ? "Loading records…" : query ? "No matching companies" : "No companies yet"}
            text={pending ? "" : query ? "Try a different company name or domain." : "Companies appear here after registration."} />
        </div>}
      </div>
      {(page > 0 || records.length > 25) && <div className="pagination">
        <button className="button secondary" disabled={page === 0 || pending} onClick={() => setPage(page - 1)}><ArrowLeft size={16} /> Previous</button>
        <span>Page {page + 1}</span>
        <button className="button secondary" disabled={records.length <= 25 || pending} onClick={() => setPage(page + 1)}>Next <ArrowRight size={16} /></button>
      </div>}
    </>}
  </section>;
}
