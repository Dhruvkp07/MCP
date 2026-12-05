export const statuses = [
  "Available", "Assigned", "Contacted", "Awaiting Response",
  "In Discussion", "Negotiation", "Deal Finalized", "Closed",
] as const;

export type Stage = (typeof statuses)[number];
export type Role = "member" | "admin";
export type Lookup = {
  company_name: string;
  available: boolean;
  status: Stage;
  last_contacted: string | null;
};
export type Contact = {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
};
export type History = {
  id: number;
  previous_status: Stage | null;
  status: Stage;
  event: string;
  occurred_at: string;
};
export type Company = {
  id: string;
  name: string;
  domain: string | null;
  status: Stage;
  owner_id: string | null;
  last_contacted: string | null;
  created_at: string;
  updated_at: string;
  contacts: Contact[];
  history: History[];
};
export type TeamMember = { id: string; email: string; role: Role; active: boolean };
export type Registration = {
  company_name: string;
  domain: string;
  contact_name: string;
  email: string;
  phone: string;
};
export type Operation =
  | "search" | "register" | "workspace" | "status" | "admin_records"
  | "members" | "member" | "transfer" | "correct" | "edit_contact" | "import";
export type Call = <T>(operation: Operation, payload?: object) => Promise<T>;
export type ImportRow = { line: number; company: string; result: string };
export type Result = { result: string };

export const accepted = new Set(["Registered", "Claimed", "Contact added", "Saved"]);

export function formatDate(date: string | null) {
  return date ? new Intl.DateTimeFormat("en", {
    month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
  }).format(new Date(date)) : "—";
}

export function formatTimestamp(timestamp: string) {
  return new Intl.DateTimeFormat("en", {
    month: "short", day: "numeric", year: "numeric", hour: "numeric",
    minute: "2-digit", timeZone: "UTC", timeZoneName: "short",
  }).format(new Date(timestamp));
}

export function resultMessage(result: string) {
  switch (result) {
    case "Registered": return "Company registered and assigned to you.";
    case "Claimed": return "Company assigned to you.";
    case "Contact added": return "Contact added to your company.";
    case "Already handled": return "This company is already being handled. Hold off on contacting it.";
    case "Conflict": return "These details match different records. Ask an administrator to review them.";
    case "Duplicate": return "This record already exists in your workspace.";
    case "Invalid": return "Check the company and contact details and try again.";
    case "Unavailable": return "This record is unavailable. Refresh and try again.";
    case "Account required": return "Create this user in Supabase Authentication before granting workspace access.";
    case "Saved": return "Changes saved.";
    default: return result;
  }
}
