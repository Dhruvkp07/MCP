import type { Call, Company, History, Lookup, Operation, Registration, Stage } from "./model";

const stamp = "2026-11-27T12:00:00Z";
const samples: [string, string, Stage, string | null][] = [
  ["Northstar Labs", "northstarlabs.example", "In Discussion", "2026-11-26"],
  ["Meridian Systems", "meridiansystems.example", "Available", null],
  ["Fieldwork Studio", "fieldworkstudio.example", "Awaiting Response", "2026-11-24"],
  ["Acme Industries", "acmeindustries.example", "Assigned", null],
  ["Clearwater Group", "clearwatergroup.example", "Contacted", "2026-11-21"],
  ["Evergreen Supply", "evergreensupply.example", "Available", null],
];

function lookup(company: Company): Lookup {
  return { company_name: company.name, available: company.status === "Available",
    status: company.status, last_contacted: company.last_contacted };
}

const nameKey = (value: string) => value.toLowerCase().trim()
  .replace(/[\s,]+(incorporated|inc|limited|ltd|llc|llp|corp|corporation|gmbh|plc)\.?$/, "")
  .replace(/[^\p{L}\p{N}]/gu, "");
const domainKey = (value: string) => value.toLowerCase().trim().replace(/^(https?:\/\/)?(www\.)?/, "").split(/[/?#]/)[0];
const phoneKey = (value: string) => value.replace(/[^0-9]/g, "").replace(/^00/, "");
const shareDomain = (a: string, b: string) => Boolean(a && b && (a === b || a.endsWith("." + b) || b.endsWith("." + a)));

export function createDemo() {
  let eventId = 1;
  const team = "sample-teammate";
  const me = "demo";
  const companies: Company[] = samples.map(([name, domain, status, last_contacted], index) => ({
    id: String(index), name, domain, status, last_contacted, owner_id: status === "Available" ? null : index === 3 ? me : team,
    created_at: stamp, updated_at: stamp,
    contacts: [{ id: `sample-${index}`, name: "Sample contact", email: `hello@${domain}`, phone: `+1 202 555 010${index}` }],
    history: [{ id: eventId++, previous_status: null, status, event: "Registered", occurred_at: stamp }],
  }));

  function record(company: Company, event: string, previous: Stage | null) {
    const occurred_at = new Date().toISOString();
    company.updated_at = occurred_at;
    const change: History = { id: eventId++, event, previous_status: previous, status: company.status, occurred_at };
    company.history.unshift(change);
  }

  function register(input: Registration) {
    const name = input.company_name.trim();
    const domain = domainKey(input.domain);
    const email = input.email.trim().toLowerCase();
    const phone = phoneKey(input.phone);
    const emailSite = email.split("@")[1] ?? "";
    const inferred = /^(gmail|yahoo|outlook|hotmail|icloud)\.com$/.test(emailSite) ? "" : emailSite;
    if (nameKey(name).length < 2 || (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) ||
        (input.phone && (phone.length < 7 || phone.length > 15)) || (input.contact_name && !email && !phone)) return "Invalid";
    const matches = companies.filter((company) => nameKey(company.name) === nameKey(name) ||
      shareDomain(domain, company.domain ?? "") || shareDomain(inferred, company.domain ?? "") ||
      company.contacts.some((contact) => (email && contact.email === email) || (phone && phoneKey(contact.phone ?? "") === phone)));
    if (matches.length > 1) return "Conflict";
    let company = matches[0];
    if (company && company.owner_id && company.owner_id !== me) return "Already handled";
    let result = "Duplicate";
    if (!company) {
      const created_at = new Date().toISOString();
      company = { id: crypto.randomUUID(), name, domain: domain || inferred || null, owner_id: me,
        status: "Assigned", last_contacted: null, contacts: [], history: [], created_at, updated_at: created_at };
      record(company, "Registered", null);
      companies.unshift(company);
      result = "Registered";
    } else if (!company.owner_id) {
      company.owner_id = me;
      company.status = "Assigned";
      record(company, "Claimed", "Available");
      result = "Claimed";
    }
    if ((email || phone) && !company.contacts.some((contact) => (email && email === contact.email) ||
      (phone && phone === phoneKey(contact.phone ?? "") && (!email || !contact.email)))) {
      company.contacts.push({ id: crypto.randomUUID(), name: input.contact_name || null, email: email || null, phone: input.phone || null });
      if (result === "Duplicate") result = "Contact added";
    }
    return result;
  }

  async function call<T>(operation: Operation, payload: object = {}): Promise<T> {
    const input = payload as Record<string, string | boolean | number>;
    const text = (key: string) => String(input[key] ?? "");
    const query = text("query").trim().toLowerCase();
    const company = companies.find((company) => company.id === input.id && company.owner_id === me);
    const page = Number(input.page ?? 0) * 25;
    let result: unknown;
    switch (operation) {
      case "search":
        result = companies.filter((item) => !query || (nameKey(query).length >= 2 && nameKey(item.name).includes(nameKey(query))) ||
          shareDomain(domainKey(query.includes("@") ? query.split("@")[1] : query), item.domain ?? "") ||
          item.contacts.some((contact) => contact.email === query || (phoneKey(query).length >= 7 && phoneKey(contact.phone ?? "") === phoneKey(query))))
          .slice(0, query ? 60 : 6).map(lookup);
        break;
      case "workspace":
        result = companies.filter((item) => item.owner_id === me && (!query || item.name.toLowerCase().includes(query) || item.domain?.includes(query)))
          .slice(page, page + 26);
        break;
      case "register":
        result = { result: register(payload as Registration) };
        break;
      case "import":
        result = (payload as { rows: Registration[] }).rows.map(register);
        break;
      case "status": {
        if (!company) { result = { result: "Unavailable" }; break; }
        const previous = company.status;
        const status = text("status") as Stage;
        const outreach = text("outreach") === "true" || (status === "Contacted" && previous !== status);
        if (outreach) company.last_contacted = new Date().toISOString().slice(0, 10);
        if (status === "Available") company.owner_id = null;
        company.status = status;
        if (previous !== status || outreach) record(company, status === "Available" ? "Released" : previous !== status ? "Status changed" : "Outreach recorded", previous);
        result = { result: "Saved" };
        break;
      }
      case "edit_contact": {
        const contact = company?.contacts.find((contact) => contact.id === input.contact_id);
        if (!contact) { result = { result: "Unavailable" }; break; }
        contact.name = text("name") || null;
        contact.email = text("email") || null;
        contact.phone = text("phone") || null;
        result = { result: "Saved" };
        break;
      }
      default:
        throw new Error("This action is unavailable in the sample workspace.");
    }
    return structuredClone(result) as T;
  }

  return { call: call satisfies Call, recent: companies.map(lookup) };
}
