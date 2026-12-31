# Deployment

## Architecture

One Cloudflare Worker (`equadis-dev`) with Static Assets serves everything on `equadis.dev`:

| Path | Source |
|---|---|
| `/`, `/equpdater/`, `/eqvoice/`, `/eqazeroth/` | This repo (Astro, `src/pages`) |
| `/octobot/**` | `docs/` of **Equadis/OctoBot**, copied into `dist/octobot` at build time by `scripts/sync-octobot.mjs` |
| `/themes.css`, `/theme.js`, `/theme/` | Taken from OctoBot's `docs/` at build time (one shared token file and its background, not committed here) |
| `www.equadis.dev/*` | 301 to `equadis.dev` (Worker, `src/worker.ts`) |

Why one Worker rather than two behind a route split: a single assets bundle needs no cross-Worker routing, keeps
`/octobot/` same-origin with the homepage (shared `localStorage` theme), and `/octobot` → `/octobot/` redirects are handled
by `html_handling: auto-trailing-slash`. OctoBot remains independently deployable because the build always pulls its
current `docs/`; nothing is duplicated in git.

Live measurements (`live.json`, `online-history.json`, `status/latest.json`, `status/history.json`, `history/*.json`) change every
few minutes in the OctoBot repo. The Worker reads those from `raw.githubusercontent.com` (60 s edge cache) and falls back to the
copy from the last deploy, so data commits never need a redeploy.

## The account page (`/account`)

`src/pages/account.astro` + `public/account.js` are the public face of the account service. The service itself stays at
`accounts.equadis.dev` (same Worker, same Durable Object, same data; EqUpdater signs in there with PKCE). The page calls its API from the
browser with the service's session cookie: `equadis.dev` and `accounts.equadis.dev` are one site, so the host-only `SameSite=Strict` cookie
is sent, and the service answers CORS only for `https://equadis.dev` (and `www`). The page has its own strict Content-Security-Policy
(`src/worker.ts`). **Deploy order: the account service first (CORS and the redirect from its old `/account`), then this site.** The old page
at `accounts.equadis.dev/account` redirects here.

## Automatic deployment

`.github/workflows/deploy.yml` builds and deploys on: push to `main`, manual run, and `repository_dispatch` of type `octobot-updated`
(sent by OctoBot's `notify-equadis-dev.yml` when its website code changes). Pull requests build and test only.

## Manual steps (cannot be done from code)

1. **Secrets in `Equadis/equadis.dev`** → Settings → Secrets → Actions: `CLOUDFLARE_API_TOKEN` (template "Edit Cloudflare Workers", plus
   *Zone → DNS → Edit* and *Zone → Workers Routes → Edit* on `equadis.dev` so Wrangler can attach the custom domains) and `CLOUDFLARE_ACCOUNT_ID`.
2. **Secret in `Equadis/OctoBot`**: `EQUADIS_DEV_DISPATCH_TOKEN`, a fine-grained PAT limited to `Equadis/equadis.dev` with *Contents: Read and write*
   (needed to send `repository_dispatch`).
3. **DNS for `www`.** A Worker custom domain needs a proxied record. Wrangler creates `equadis.dev` and `www.equadis.dev` records automatically
   *only if no conflicting record exists*. If the first deploy reports a conflict on `www`, delete the placeholder `www` record in the
   dashboard (DNS → Records) and redeploy. Do not touch the Resend (email) records; they are different names.
4. **Deploy the CORS change of the OctoBot Workers before the cutover.** `octometrics.eqvoice.workers.dev` only answers
   `https://equadis.github.io` today; the change on the OctoBot PR also allows `https://equadis.dev`. Until that Worker is deployed
   (OctoBot owner, `wrangler deploy` in `cloudflare/octometrics`), Auction House, World Chat, Server Status uptime and World Info show their
   "could not be refreshed" states on `equadis.dev`. The population Worker already answers `*`.
5. **Cutover.** Validate `https://equadis.dev/octobot/` first. Only then (separately) replace GitHub Pages with a redirect page and update
   `og:` URLs, `DEFAULT_GRAPH_URL` (`octobot/serverinfo.py`) and the README links. None of that is done here.

## Local development

```
git clone https://github.com/Equadis/OctoBot ../OctoBot-equadis   # or set OCTOBOT_DIR
npm install
npm run build && npx wrangler dev   # http://localhost:8787
npm test
```
