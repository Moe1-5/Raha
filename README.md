# Rihlat Al Raha

Current release status and remaining launch gates:
[Production readiness — October 18](PRODUCTION_READINESS.md). The full reservation
release is not approved/deployed; the existing marketing site stays independent.

Mobile-first hotel marketing and reservation-request website built with React, TypeScript, Vite, Tailwind CSS, Lucide, and React Icons.

The new local-only three-role reservation system lives in this worktree too. See [RESERVATION_SYSTEM.md](RESERVATION_SYSTEM.md) for the customer `/book`, Raha `/admin`, hotel `/staff`, API, demo setup, and live-launch gates. It is **not deployed**; online booking remains disabled on the published marketing site.

## Local development

For the complete local reservation review (database + API + frontend), keep
Docker Desktop open and run this from the repository root:

```powershell
docker compose up --watch
```

Open http://127.0.0.1:4177/book. Existing `api/.env` is loaded automatically;
pending migrations and development reloads run inside the containers. See
[LOCAL_DOCKER.md](LOCAL_DOCKER.md) for accounts, authenticator codes, environment
overrides, preserved database data, and stopping/rebuilding. This is local review
only, never a production deployment.

For frontend-only development outside Docker, use Bun and Node.js 20.19 or newer.

```bash
bun install --frozen-lockfile
bun run dev
```

Create a production build with:

```bash
bun run build
bun run preview
```

## Deploying to Vercel

Import this directory as a Vercel project. Vercel will use the included `vercel.json` configuration:

- Build command: `pnpm build:release` (rejects accidental demo/transient API builds)
- Output directory: `dist`
- Framework: Vite

The currently published marketing website is frontend-only and does not require environment secrets. The local reservation backend in `api/` needs separate hosting and a database before deployment. If the primary WhatsApp number changes, add this public environment variable in Vercel:

```text
VITE_WHATSAPP_NUMBER=966509530219
```

Use the international number without `+`, spaces, or punctuation.

## How the WhatsApp integration works

The first release uses WhatsApp click-to-chat links:

```text
https://wa.me/<number>?text=<encoded-message>
```

The quick actions create a short localized message. The optional reservation form builds a detailed message containing the selected hotel, dates, room and guest counts, name, phone, and notes. The browser then opens WhatsApp or WhatsApp Web.

This is not the WhatsApp Business Cloud API. It:

- requires no backend, API token, Meta application, or webhook;
- does not send messages automatically—the visitor reviews and sends the message;
- cannot confirm delivery, synchronize conversations, or automate replies;
- stores no reservation data on the website.

A later phase can add the WhatsApp Business Cloud API through a server-side Vercel Function. API tokens must never be placed in `VITE_*` variables because those values are included in browser code.

## Content and language behavior

- Arabic, English, and Turkish interfaces are included.
- Arabic campaign graphics are used in Arabic and English.
- Turkish campaign graphics appear only when Turkish is selected.
- The selected language is saved in the visitor's browser.
