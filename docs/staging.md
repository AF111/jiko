# Staging deployment

Jiko's staging environment is intentionally isolated from production. The
checked-in configuration targets `https://staging.jiko.so` and never reuses
the production D1 database or R2 bucket.

| Resource          | Staging value         |
| ----------------- | --------------------- |
| Worker            | `jiko-staging`        |
| Custom domain     | `staging.jiko.so`     |
| D1 database       | `jiko-staging-db`     |
| R2 bucket         | `jiko-staging-public` |
| Build environment | `staging`             |

Wrangler bindings, variables, and secrets do not inherit into named
environments. Keep the complete staging definitions in `wrangler.jsonc`; do not
remove them in favor of the production bindings.

## One-time Cloudflare setup

Prerequisites:

- `jiko.so` is an active zone in the same Cloudflare account as the Worker.
- Wrangler is authenticated to that account.
- `staging.jiko.so` has no existing conflicting `A`, `AAAA`, or `CNAME`
  record.

The checked-in staging binding uses the dedicated `jiko-staging-db` database.
If that resource needs to be recreated in another Cloudflare account, create it
with:

```bash
pnpm exec wrangler d1 create jiko-staging-db
```

Copy the returned database ID into only the
`env.staging.d1_databases[0].database_id` field in `wrangler.jsonc`. Never
replace the root `jiko_db` binding: the root configuration belongs to
production.

The staging environment likewise uses a dedicated R2 bucket. Create it only if
it does not already exist:

```bash
pnpm exec wrangler r2 bucket create jiko-staging-public
```

Use independent staging credentials. Do not reuse the production Better Auth
secret:

```bash
pnpm exec wrangler secret put BETTER_AUTH_SECRET --env staging
pnpm exec wrangler secret put CUSTOMER_AUTH_SECRET --env staging
pnpm exec wrangler secret put TURNSTILE_SITE_KEY --env staging
pnpm exec wrangler secret put TURNSTILE_SECRET_KEY --env staging
```

If this environment was deployed before the Cloudflare Email migration, remove
the obsolete Resend secret and the duplicate secret-form sender value. The
sender remains configured as the non-secret `EMAIL_FROM` Wrangler
variable:

```bash
pnpm exec wrangler secret delete RESEND_API_KEY --env staging
pnpm exec wrangler secret delete AUTH_EMAIL_FROM --env staging
```

Staff login email uses the Cloudflare Email Service `EMAIL` binding.
Onboard `jiko.so` in Email Service, publish the required SPF/DKIM records, and
authorize `no-reply@email.jiko.so` before deploying staging. The sender is a
non-secret Wrangler variable and the binding is restricted to that address.
The separate `CONTACT_EMAIL` binding is additionally restricted to
`contact@jiko.so`, and contact submissions set the visitor's address only as
`Reply-To`. Do not enable either binding's `remote` option for routine local
development because it sends real messages. Arbitrary staff recipients require
Cloudflare Email Sending on a Workers Paid plan; Email Routing by itself is
limited to verified destination addresses.

Create a Turnstile widget for `staging.jiko.so`, then store its public site key
and private secret with the commands above. Login OTP requests and contact form
submissions fail closed if Turnstile is unavailable or not configured. Local
development falls back to Cloudflare's official always-pass test key pair.

Never commit secret values to `wrangler.jsonc` or an environment file.
`CUSTOMER_AUTH_SECRET` signs customer OTP challenges independently from staff
authentication and should be generated as a separate high-entropy value.

The current EVC Plus and eDahab adapters create manual USSD payment
instructions. Their phone numbers, merchant codes, and enabled state are
restaurant data stored in D1, not Worker secrets. A future provider that calls a
gateway API must add its credential names to `env.staging.secrets.required` and
provision them with `wrangler secret put ... --env staging`.

Customer SMS delivery is intentionally a no-op during this phase. Staging logs
the generated OTP to Worker logs for testing; do not use real customer phone
numbers until an SMS delivery adapter replaces that behavior.

Image uploads enforce authentication, permission-specific scopes, content
signature checks, a 5 MB object limit, and per-restaurant R2 capacity limits.
For public staging, also configure a Cloudflare rate-limiting rule for
`/api/upload` and authentication endpoints so abusive requests are rejected
before they consume Worker time.

Apply the checked-in migrations only to the staging binding:

```bash
pnpm db:mig:staging
```

The command resolves `DB` from `env.staging`; it cannot target the production
D1 ID unless someone explicitly replaces the staging binding with it.

## Validate and deploy

Run a complete staging build and Wrangler dry run first:

```bash
pnpm deploy:staging:dry-run
```

The build may warn that the required secrets are absent from local development
files. That is expected when they only exist in Cloudflare. Before the first
deployment, confirm the remote staging names without exposing their values:

```bash
pnpm exec wrangler secret list --env staging
```

After the dry run and migrations succeed:

```bash
pnpm deploy:staging
```

The Cloudflare Vite plugin selects a Wrangler environment at **build time**.
`build:staging` sets both `CLOUDFLARE_ENV=staging` and `APP_ENV=staging`, then
Wrangler deploys the generated, flattened configuration with `--env staging`.
The explicit flag is an additional safety check: Wrangler refuses deployment
when it does not match the environment embedded during the build.

The custom-domain route asks Cloudflare to create and manage the required DNS
record and TLS certificate. Do not add a manual CNAME to a `workers.dev`
hostname. The staging environment has `workers_dev` disabled, so its supported
public entry point is only `https://staging.jiko.so`.

## Verification checklist

After deployment, verify:

1. `https://staging.jiko.so` serves the staging build and reports the
   `staging` environment in release diagnostics.
2. Email-code authentication uses the staging Better Auth secret and callback
   URL, requires a valid Turnstile token, and Cloudflare Email Service delivers
   from `no-reply@email.jiko.so`.
3. A staging write appears in `jiko-staging-db`, not `jiko_db`.
4. An uploaded image can be read through
   `https://staging.jiko.so/api/images/...` and is stored in
   `jiko-staging-public`.
5. Production remains reachable and its D1/R2 data is unchanged.
6. A customer OTP appears only in staging Worker logs, creates a staging
   customer session, and never writes to production.
7. EVC Plus and eDahab payment instructions use the restaurant's staging
   payment settings and never expose another restaurant's wallet configuration.
8. The contact form rejects missing/replayed Turnstile tokens and sends to
   `contact@jiko.so` with the visitor's address as `Reply-To`.

Cloudflare references:

- [Wrangler environments](https://developers.cloudflare.com/workers/wrangler/environments/)
- [Cloudflare Vite plugin environments](https://developers.cloudflare.com/workers/vite-plugin/reference/cloudflare-environments/)
- [Custom Domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)
- [D1 Wrangler commands](https://developers.cloudflare.com/d1/wrangler-commands/)
- [R2 Wrangler commands](https://developers.cloudflare.com/r2/reference/wrangler-commands/)
- [Cloudflare Email Service Workers API](https://developers.cloudflare.com/email-service/api/send-emails/workers-api/)
- [Cloudflare email send bindings](https://developers.cloudflare.com/email-service/configuration/send-bindings/)
- [Cloudflare Turnstile server validation](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/)
- [Cloudflare Turnstile testing keys](https://developers.cloudflare.com/turnstile/troubleshooting/testing/)
