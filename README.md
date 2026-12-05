# MCP

## Relay · Marketing Coordination

Relay gives a B2B marketing team one place to check whether a company is being handled before reaching out. It uses Next.js App Router, TypeScript, Tailwind CSS and Supabase.

## Run locally

1. Use Node.js 22 or later and run `npm ci`.
2. Run `npm run dev` and open [localhost:3000](http://localhost:3000). Without Supabase settings, the app offers a sample workspace with fictional data. Changes there disappear on reload.
3. Connect Supabase to enable real accounts and shared records.

## Connect Supabase

1. Create or select a Supabase project for this workspace. Run [the migration](supabase/migrations/20261205115603_marketing_coordination.sql) through the Supabase CLI or SQL Editor. Keep the `relay_private` schema out of the Data API's exposed schema list. The app uses the `public.relay` RPC.
2. Copy `.env.example` to `.env.local`. Set the project URL and publishable key from the Supabase dashboard. Restart the app. The app uses each user's Supabase session and needs no service key.
3. Disable public sign-ups in Supabase Authentication. Provision your first administrator's confirmed email/password account in Authentication → Users.
4. Run this one-time statement in the SQL Editor using that account's email.

```sql
insert into relay_private.members (id, role)
select id, 'admin'
from auth.users
where lower(email) = lower('admin@your-company.example')
on conflict (id) do update
set role = 'admin', active = true;
```

5. Sign in as the administrator. Use **Administration → Users** to grant or disable access and set roles for provisioned Auth accounts. Use **Administration → Records** to correct details, change status, release a company, or transfer it to an active member. When disabling someone, transfer or release their companies as needed.
6. Run `npm run build` and `npm start` to serve the production build. Use HTTPS and configure the same two public Supabase settings in your hosting environment.

## Coordination rules

- The lookup response includes company name, availability, status and last-contacted date. Contact details and history are available to the current owner and administrators in their respective workspaces. Ownership identities appear only in the admin record controls. Relay has no conversation fields.
- A company has one current owner. Registering it claims it for the signed-in member, and other people at the same company share its availability. Choosing **Available** releases the claim. **Closed** and **Deal Finalized** retain it until release.
- The database normalizes company names and common legal suffixes, website domains, email addresses and phone formatting. A recognized business email domain can identify another person at the same company. Include international calling codes in phone data. Conflicting matches are skipped and should be reviewed by an administrator.
- Moving to **Contacted** or checking **Record outreach now** stamps the last contact date. The database records registration, status changes, ownership changes and outreach timestamps. The lookup date is displayed in UTC.
- Bulk import takes UTF-8 CSV or Excel `.xlsx` files with up to 500 populated rows and a 2 MB size limit. Add a `Company name` header to the first row. Optional headers are `Website domain`, `Contact name`, `Email address` and `Phone number`. Excel uses the first sheet. Format phone numbers as text. Imports go through the same claim and duplicate checks as manual registration.

## Verify

```sh
npm run lint
npm run typecheck
npm run test:database
npm run build
```

The database test runs the migration in embedded PostgreSQL with separate member and admin roles. It covers search projection, company claims, contact duplicates, import outcomes, access revocation and record history.
