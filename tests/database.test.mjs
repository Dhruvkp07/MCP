import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const alice = "00000000-0000-4000-8000-000000000001";
const bob = "00000000-0000-4000-8000-000000000002";
const admin = "00000000-0000-4000-8000-000000000003";
const guest = "00000000-0000-4000-8000-000000000004";

test("database gates company ownership, search projection, imports, history, and admin actions", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key, email text not null);
    create function auth.uid() returns uuid language sql stable as
      'select nullif(current_setting(''request.jwt.claim.sub'', true), '''')::uuid';
    grant usage on schema auth to authenticated;
    insert into auth.users values
      ('${alice}', 'alice@team.example'), ('${bob}', 'bob@team.example'),
      ('${admin}', 'admin@team.example'), ('${guest}', 'guest@team.example');
  `);
  const migrations = new URL("../supabase/migrations/", import.meta.url);
  for (const migration of (await readdir(migrations)).filter((name) => name.endsWith(".sql")).sort()) {
    await db.exec(await readFile(new URL(migration, migrations), "utf8"));
  }
  await db.exec(`
    insert into relay_private.members (id, role) values
      ('${alice}', 'member'), ('${bob}', 'member'), ('${admin}', 'admin');
  `);

  async function as(user, query, params) {
    return db.transaction(async (tx) => {
      await tx.exec("set local role " + (user ? "authenticated" : "anon"));
      await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [user ?? ""]);
      return tx.query(query, params);
    });
  }
  async function call(user, operation, payload = {}) {
    const { rows } = await as(user, "select public.relay($1, $2::jsonb) as result", [operation, JSON.stringify(payload)]);
    return rows[0].result;
  }

  await assert.rejects(call(null, "search"), { code: "42501" });
  await assert.rejects(call(guest, "search"), { code: "42501" });
  await assert.rejects(call(bob, "admin_records"), { code: "42501" });
  await assert.rejects(as(bob, "select * from relay_private.companies"), { code: "42501" });
  await assert.rejects(as(bob, "select * from relay_private.contacts"), { code: "42501" });
  await assert.rejects(as(bob, "select relay_private.register($1, '{}')", [alice]), { code: "42501" });

  assert.deepEqual(await call(alice, "register", {
    company_name: "Northstar Labs, LLC", domain: "https://www.northstar.example/path",
    contact_name: "First Contact", email: "HELLO@northstar.example", phone: "+1 (202) 555-0123",
  }), { result: "Registered" });
  for (const query of ["Northstar Labs", "hello@northstar.example", "Someone@dept.northstar.example",
    "0012025550123", "https://www.northstar.example?ref=home", "Northstar"]) {
    assert.deepEqual(await call(bob, "search", { query }), [{
      company_name: "Northstar Labs, LLC", available: false, status: "Assigned", last_contacted: null,
    }]);
  }
  assert.deepEqual(await call(bob, "register", {
    company_name: "Northstar", email: "different@research.northstar.example",
  }), { result: "Already handled" });
  assert.deepEqual(await call(bob, "workspace"), []);
  assert.equal((await call(alice, "workspace"))[0].contacts[0].name, "First Contact");
  const [{ id }] = await call(alice, "workspace");
  assert.deepEqual(await call(bob, "status", { id, status: "Closed" }), { result: "Unavailable" });
  assert.deepEqual(await call(alice, "status", { id, status: "Contacted" }), { result: "Saved" });
  const [afterContact] = await call(bob, "search", { query: "Northstar" });
  assert.equal(afterContact.status, "Contacted");
  assert.match(afterContact.last_contacted, /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(await call(alice, "status", { id, status: "Closed" }), { result: "Saved" });
  assert.equal((await call(bob, "search", { query: "Northstar" }))[0].available, false);
  assert.deepEqual(await call(alice, "status", { id, status: "Available" }), { result: "Saved" });
  assert.equal((await call(bob, "search", { query: "Northstar" }))[0].available, true);

  assert.deepEqual(await call(bob, "import", { rows: [
    { company_name: "Northstar Labs", email: "second@northstar.example" },
    { company_name: "Northstar Labs", email: "second@northstar.example" },
    { company_name: "Northstar Labs", email: "third@northstar.example" },
    { company_name: "New Company", email: "invalid@" },
    { company_name: "Other Company", domain: "other.example" },
    { company_name: "Other Company", domain: "northstar.example" },
  ] }), ["Claimed", "Duplicate", "Contact added", "Invalid", "Registered", "Conflict"]);
  const record = (await call(bob, "workspace")).find((item) => item.id === id);
  assert.equal(record.contacts.length, 3);
  assert.deepEqual(record.history.map(({ status }) => status), ["Assigned", "Available", "Closed", "Contacted", "Assigned"]);
  const contact = record.contacts.find(({ email }) => email === "third@northstar.example");
  assert.deepEqual(await call(alice, "edit_contact", { id, contact_id: contact.id, email: "new@northstar.example" }),
    { result: "Unavailable" });
  assert.deepEqual(await call(bob, "edit_contact", { id, contact_id: contact.id, email: "new@northstar.example" }),
    { result: "Saved" });
  assert.deepEqual(await call(admin, "correct", { id, name: "Northstar Research", domain: "northstar.example" }),
    { result: "Saved" });
  assert.deepEqual(await call(admin, "transfer", { id, owner_id: alice }), { result: "Saved" });
  assert.equal((await call(alice, "workspace"))[0].name, "Northstar Research");
  assert.equal((await call(alice, "workspace"))[0].history[0].event, "Reassigned");
  assert.equal((await call(admin, "admin_records")).find((item) => item.id === id).owner_id, alice);
  assert.equal((await call(bob, "search", { query: "northstar.example" }))[0].company_name, "Northstar Research");
  assert.deepEqual(await call(admin, "member", { email: "bob@team.example", role: "member", active: false }), { result: "Saved" });
  await assert.rejects(call(bob, "search"), { code: "42501" });
  assert.deepEqual(await call(admin, "member", { email: "guest@team.example", role: "member", active: true }), { result: "Saved" });
  assert.deepEqual(await call(guest, "profile"), { role: "member" });
});
