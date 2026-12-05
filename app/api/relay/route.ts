import { supabaseConfig, supabaseServer } from "@/lib/supabase";
import type { Operation } from "@/lib/model";

const allowed = new Set<Operation>([
  "search", "register", "workspace", "status", "admin_records",
  "members", "member", "transfer", "correct", "edit_contact", "import",
]);

const headers = { "Cache-Control": "private, no-store" };

export async function POST(request: Request) {
  if (request.headers.get("sec-fetch-site") === "cross-site") {
    return Response.json({ error: "Forbidden." }, { status: 403, headers });
  }
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return Response.json({ error: "Expected JSON." }, { status: 415, headers });
  }
  if (!supabaseConfig()) {
    return Response.json({ error: "The workspace is unavailable." }, { status: 503, headers });
  }
  let body;
  try {
    const content = await request.text();
    if (content.length > 600_000) return Response.json({ error: "Request is too large." }, { status: 413, headers });
    body = JSON.parse(content);
  } catch {
    return Response.json({ error: "Invalid request." }, { status: 400, headers });
  }
  if (!allowed.has(body?.operation) || !body.payload || Array.isArray(body.payload) || typeof body.payload !== "object") {
    return Response.json({ error: "Invalid request." }, { status: 400, headers });
  }
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("relay", { operation: body.operation, payload: body.payload });
  if (error) {
    const denied = error.code === "42501" || error.code === "PGRST301" || error.code === "PGRST303";
    const invalid = error.code.startsWith("22");
    return Response.json({
      error: denied ? "Your workspace access has expired or changed. Sign in again."
        : invalid ? "Check the details and try again." : "The workspace could not complete the request.",
    }, { status: denied ? 403 : invalid ? 400 : 503, headers });
  }
  return Response.json({ data }, { headers });
}
