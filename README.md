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

Add a Resend API key and a sender on a verified domain for login email delivery.
When those two values are absent in development, the login code is printed to
the server console for local testing. It is never logged in production.

## Database changes

```bash
pnpm db:gen
pnpm db:mig:local
```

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

`db:mig` targets the standalone SQLite/D1 HTTP connection configured for
Drizzle Kit. The development server uses Wrangler's local D1 store, so use
`db:mig:local` when developing and `db:mig:remote` for the deployed D1 database.

## Item and brand images

Images are uploaded to the `MENU_IMAGES` Cloudflare R2 binding. Create the
bucket before deployment:

```bash
pnpm exec wrangler r2 bucket create jiko-menu-images
```

By default images are served through the app's `/api/images/*` edge route. Set
`R2_PUBLIC_URL` in `wrangler.jsonc` to an R2 custom domain if you prefer direct
public delivery. Uploads require a valid restaurant-owner session and accept
JPG, PNG, WebP, or AVIF files up to 5 MB.

## Production

Store secrets in Cloudflare rather than committing a production environment
file:

```bash
pnpm exec wrangler secret put BETTER_AUTH_SECRET
pnpm exec wrangler secret put RESEND_API_KEY
pnpm exec wrangler secret put AUTH_EMAIL_FROM
pnpm deploy
```

The D1 binding is named `DB` in `wrangler.jsonc`.

## Validation

```bash
pnpm exec tsc --noEmit
pnpm build
```
