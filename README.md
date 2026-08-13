# Jiko

Jiko is a simple hosted-menu SaaS for restaurants, built with TanStack Start,
Drizzle ORM, Cloudflare D1, Better Auth, Tailwind CSS, and shadcn-style admin
components.

Restaurant owners sign in with a one-time email code, set up their restaurant,
and manage categories and items. Their public pages are available at:

- `/r/<restaurant-slug>` — restaurant landing page
- `/r/<restaurant-slug>/menu` — searchable public menu
- `/dashboard` — overview of items, categories, stock, and customers
- `/dashboard/categories` — category list; create and edit on dedicated slug routes
- `/dashboard/items` — item list; details and variants use dedicated slug routes
- `/dashboard/discounts` — discount-code management
- `/dashboard/customers` — searchable customer directory
- `/dashboard/settings` — restaurant identity, logo, branches, and primary branch

## POS terminals

The POS is online-first. It uses oRPC and TanStack Query for every read and
write; it does not cache orders, customers, payments, or pending mutations on a
device. An active internet connection is required. When a POS navigation cannot
reach the application, the service worker serves only a short offline notice.

Terminal setup is separate from management login:

1. A restaurant administrator selects the intended location, opens
   **Dashboard → Settings → POS devices**, enters a terminal name, and clicks
   **Create terminal**.
2. The server creates the pending terminal and shows its six-character
   organization code plus a one-time eight-character activation code. The
   activation code is shown only in that response and expires after 24 hours.
3. On `/pos`, enter both administrator-provided codes. The terminal never
   generates or retrieves an activation secret anonymously. Invalid attempts
   are throttled, and a code can activate only its pre-created terminal once.
4. Successful redemption issues an opaque, `HttpOnly` terminal registration
   cookie. Tokens are `Secure` in production, `SameSite=Strict`, expire after
   90 days, rotate after 30 days of use, and are never stored in local storage.
5. A cashier then signs in on the activated terminal with their username and
   PIN. PINs are salted PBKDF2 verifiers, not plaintext values. Cashier sessions
   are terminal- and restaurant-bound, idle after two hours, and have a hard
   12-hour lifetime independent of management sessions. Five failed PIN
   attempts lock that terminal’s cashier sign-in for 15 minutes.

Administrators can deactivate or revoke a terminal from POS devices. The next
POS request validates the registration token server-side; revoked, expired, or
unknown tokens return the device to activation. To pair a revoked device again,
the administrator explicitly issues a fresh one-time activation code. A
terminal may only query or mutate the branch attached to its validated
registration, regardless of IDs sent by the browser.

## Local setup

```bash
pnpm install
cp .env.example .env.local
pnpm db:mig:local
pnpm dev
```

Generate `BETTER_AUTH_SECRET` with:

```bash
pnpm dlx @better-auth/cli secret
```

Staff login codes are delivered through the Cloudflare Email Service
`AUTH_EMAIL` Worker binding. Onboard `jiko.so` in Email Service and authorize
the checked-in `login@jiko.so` sender before deployment. Local Wrangler
development simulates the binding and records the generated message instead of
sending real email unless a remote binding is explicitly enabled. Sending to
arbitrary login recipients requires Cloudflare Email Sending on a Workers Paid
plan; an Email Routing-only binding can send only to verified destinations.

## Database changes

```bash
pnpm db:gen
pnpm db:check
pnpm db:mig
```

`db:mig` applies pending migrations to Wrangler's local D1 database. Use
`db:mig:remote` only when you intentionally want to migrate the deployed D1
database.

The migrations in `drizzle/` create one restaurant identity with logo-free
branches, plus categories, items, variants, item assignments, discounts, and customers.
Prices use clean domain names such as `price`, `cost_price`, and `sale_price`
while remaining integer cent amounts in storage. Apply the migrations to the
production D1 database before deploying.

Domain tables use the shared `primaryKey()` utility. Restaurant-facing reference
codes are generated automatically using compact sequences such as `ITM1001`,
`CAT1001`, and `VAR1001`.

Items own their base cost and sale prices and can belong to multiple categories.
Optional variant groups render as pills, selects, or checkboxes. Variant options
inherit blank prices from the item; addon options add their sale price to the
item base price. Creating an item does not create a placeholder variant.

Restaurant, branch, item, and category slugs are generated with
`@sindresorhus/slugify`. Public menu branch selection is represented as
`/r/<restaurant-slug>/menu?branch=<branch-slug>`.

Wrangler is the only migration runner for D1 in this project. Do not use
`drizzle-kit migrate` or `drizzle-kit push` against Wrangler's internal SQLite
file because those commands use a different migration ledger.

## Item and brand images

Images are uploaded to the `JIKO_PUBLIC_BUCKET` Cloudflare R2 binding. Create the
bucket before deployment:

```bash
pnpm exec wrangler r2 bucket create jiko-menu-images
```

By default images are served through the app's `/api/images/*` edge route. Set
`R2_PUBLIC_URL` in `wrangler.jsonc` to an R2 custom domain if you prefer direct
public delivery. Uploads require a valid restaurant-owner session and accept
JPG, PNG, WebP, or AVIF files up to 5 MB.

## Staging

The isolated Cloudflare staging environment is configured for
`https://staging.jiko.so`. It uses its own Worker, D1 database, R2 bucket, and
secrets. Complete the one-time resource and domain setup before running a
staging deployment:

- [Staging deployment runbook](docs/staging.md)

## Production

Store secrets in Cloudflare rather than committing a production environment
file:

```bash
pnpm exec wrangler secret put BETTER_AUTH_SECRET
pnpm exec wrangler secret put APP_SECRET
pnpm deploy
```

The D1 binding is named `DB` and the outbound login-email binding is named
`AUTH_EMAIL` in `wrangler.jsonc`. The configured sender address is not a secret;
Cloudflare restricts the binding to that sender.

## Validation

```bash
pnpm exec tsc --noEmit
pnpm build
```
