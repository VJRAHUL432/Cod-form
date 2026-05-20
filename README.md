# Cod-form

A Shopify Cash-on-Delivery (COD) order-form app — clone of Releasit COD Form.
Lets shoppers place COD orders without going through Shopify Checkout, with
upsells, OTP verification, pixel tracking, abandoned-form recovery and
Google Sheets export.

## Features

- 1-click **COD button** + **embedded form** (theme app extension)
- **Form designer** in the embedded admin (fields, layout, copy, color)
- **Order creation** via Admin GraphQL `draftOrderCreate` + `draftOrderComplete`
  (financial status `pending`, configurable tag, optional COD fee line item)
- **Upsells / downsells / quantity offers** stored per shop
- **OTP phone verification** with pluggable providers: Twilio, MSG91, WhatsApp Cloud API
- **Pixel tracking** server-side (Meta Conversions API, TikTok Events API) + client-side gtag
- **Abandoned form recovery** via `navigator.sendBeacon`
- **Google Sheets** export (service-account JWT, no `googleapis` dep)
- **GDPR webhooks** (`customers/data_request`, `customers/redact`, `shop/redact`)
- **Embedded admin** in Shopify (Remix + Polaris + App Bridge)

## Tech stack

- Remix 2 + Vite
- `@shopify/shopify-app-remix` (October 2024 API), embedded auth strategy
- `@shopify/polaris` 13 + App Bridge React 4
- Prisma + SQLite (dev) — switch to Postgres for prod
- Theme App Extension (Liquid + plain JS, no bundler)

## Project layout

```
Cod-form/
├── shopify.app.toml             # App config: scopes, webhooks, app proxy
├── prisma/schema.prisma         # All models
├── app/                         # Remix app (admin + APIs)
│   ├── shopify.server.ts        # shopifyApp() bootstrap
│   ├── db.server.ts             # Prisma client
│   ├── routes/
│   │   ├── _index/              # Public landing
│   │   ├── app.*.tsx            # Embedded admin pages (Polaris)
│   │   ├── auth.*               # OAuth + login
│   │   ├── webhooks.*           # app/uninstalled + GDPR
│   │   └── proxy.*              # Storefront API (App Proxy)
├── lib/
│   ├── orders.ts                # GraphQL: createCodOrder
│   ├── otp/{twilio,msg91,whatsapp,index}.ts
│   ├── pixels/index.ts          # Meta CAPI + TikTok Events
│   └── sheets/sync.ts           # Sheets append (JWT auth)
└── extensions/cod-form-theme/   # Theme App Extension
    ├── blocks/{cod-button,cod-form-embed}.liquid
    ├── snippets/cod-form-modal.liquid
    └── assets/{cod-form.js,cod-form.css}
```

## Getting started (local development)

### Prerequisites

- [Node.js](https://nodejs.org) ≥ 18.20
- [Shopify Partner](https://partners.shopify.com) account
- A Shopify development store
- `npm i -g @shopify/cli@latest`

### 1. Install

```bash
npm install
```

### 2. Set up the database

```bash
npx prisma migrate dev --name init
```

This creates `prisma/dev.sqlite` and generates the Prisma client.

### 3. Link to a Shopify app

If you don't have an app yet:

```bash
npm run shopify -- app config link
# follow prompts to create a new app in your Partners account
```

Edit `shopify.app.toml` to set your `dev_store_url` and `client_id` is filled
automatically by `shopify app config link`.

### 4. Configure environment

```bash
cp .env.example .env
```

`SHOPIFY_API_KEY` / `SHOPIFY_API_SECRET` are injected by `shopify app dev`,
so you don't need to fill those manually. Other variables (Twilio, MSG91,
WhatsApp, Meta CAPI, Google Sheets) are optional — set them only if you
enable the corresponding feature.

### 5. Run the dev server

```bash
npm run dev
```

The CLI tunnels your local server, prints the install URL, and hot-reloads
both the admin and the theme extension.

### 6. Install on your dev store

Open the URL printed by `shopify app dev` in your browser. After install
you'll land in the embedded admin.

### 7. Add the theme block

In your dev store: **Online Store → Themes → Customize → Product page →
Add block → Apps → "COD Button"** (or "COD Form (embed)").

## Configuration

### App Proxy

In `shopify.app.toml`:

```toml
[app_proxy]
url = "https://your-app.example.com/proxy"
subpath = "cod-form"
prefix = "apps"
```

This makes storefront calls to `/apps/cod-form/<route>` reach your app's
`/proxy/<route>` after Shopify HMAC-signs them. Re-deploy the config after
changing this:

```bash
npm run deploy
```

### OTP providers

Configure server-side credentials in `.env`:

| Provider  | Variables                                                   |
| --------- | ----------------------------------------------------------- |
| Twilio    | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM`     |
| MSG91     | `MSG91_AUTH_KEY`, `MSG91_TEMPLATE_ID`                       |
| WhatsApp  | `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_TEMPLATE_NAME` |

Then pick the provider per shop in **Embedded admin → OTP**.

### Pixels

Set per-shop pixel IDs in **Embedded admin → Pixels**. Server-side firing
also requires:

- Meta: `META_CONVERSIONS_ACCESS_TOKEN`
- TikTok: `TIKTOK_EVENTS_ACCESS_TOKEN`

### Google Sheets export

1. Create a [Google Cloud service account](https://console.cloud.google.com/),
   enable the **Sheets API**, download its JSON key.
2. Base64-encode the JSON: `base64 -i key.json | tr -d '\n'`.
3. Set `GOOGLE_SERVICE_ACCOUNT_B64` in `.env` to that string.
4. Create a spreadsheet and **share it (Editor)** with the service account
   email (`*@*.iam.gserviceaccount.com`).
5. Copy the spreadsheet ID into **Embedded admin → Google Sheets**.

## Deployment

### App config

```bash
npm run deploy
```

This pushes `shopify.app.toml`, scopes, webhook subscriptions and the
theme extension to Shopify.

### Hosting the Remix server

Any Node host works. Recommended:

- **Fly.io** (Shopify-recommended, has a working `Dockerfile` template)
- **Render** / **Railway**
- **Vercel** (use the Remix Vite template adapter)

Production needs:

```bash
npm run build
npm run setup    # prisma migrate deploy
npm start
```

Switch the Prisma datasource to Postgres for production:

```prisma
datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}
```

## API surface (storefront ↔ /apps/cod-form/\*)

| Method | Path                              | Purpose                                  |
| ------ | --------------------------------- | ---------------------------------------- |
| GET    | `/apps/cod-form/form-config`      | Form layout, fields, settings, upsells   |
| POST   | `/apps/cod-form/create-order`     | Create the COD order                     |
| POST   | `/apps/cod-form/otp/send`         | Generate + dispatch OTP                  |
| POST   | `/apps/cod-form/otp/verify`       | Verify OTP code                          |
| POST   | `/apps/cod-form/abandoned`        | Capture in-progress form (sendBeacon)    |

All requests are HMAC-validated by Shopify's app-proxy signature.

## Roadmap (post-MVP)

- [ ] Drag-and-drop field reorder in form designer
- [ ] Conditional logic (show/hide fields by country)
- [ ] Cart drawer integration (currently single-product only)
- [ ] Order-confirmation SMS/WhatsApp template per shop
- [ ] Built-in fraud-score (block known fake-order patterns)
- [ ] Country-specific phone validation (libphonenumber-js)
- [ ] Per-product COD eligibility rules
- [ ] Abandoned-form auto-recovery via WhatsApp/SMS broadcast
- [ ] Multi-language form translations (admin-managed)
- [ ] Analytics dashboard with charts (Recharts)

## Security notes

- Storefront APIs trust **only** Shopify's app-proxy signature; never
  expose internal admin auth on `/proxy/*`.
- OTP codes are stored as SHA-256 hashes; raw codes leave the server only
  through the SMS / WhatsApp provider.
- Rate-limit on OTP send is per `(shop, phone)`, 3 per 60s.
- GDPR webhooks delete shop data on `shop/redact`.
- Tighten the `scopes` in `shopify.app.toml` if you don't need all listed.

## License

Proprietary — internal/private build.
