# HQC analytics dashboard

A small Cloudflare Worker that shows High Quality Clean's website figures from
PostHog EU project **381052**: visitors and pages viewed, daily trend, sources,
most viewed pages, tracked links and partners, Essential Clean™ booking interest,
the enquiry journey (started, sent, accepted by the website), form problems,
and calls, clicks and booking interest for the last 7, 30 or 90 London calendar
days, compared with the same number of days before. The current period
includes today so far; the earlier period is complete, and the page says so.

Headline enquiries count only the quote, quick enquiry and introductory offer
forms. Other forms are listed separately. Enquiry journey and action figures are
event counts, not people, so the page shows no conversion percentages.

Booking page views and Launch27 booking link clicks are always shown, including
zero. The page says that completed bookings and payments are recorded separately
in Launch27, and that current website tracking started on 10 December 2026:
earlier history is unavailable in this view, not zero. In the daily figures,
days before 10 December 2026 are marked Unavailable (no figure, no bar), 10
December is marked partial, and later days with no visits show a real 0.
Previous-period comparisons are hidden until the earlier period starts after 10
December 2026, so it is fully tracked.

Sources include Google Business Profile (`gbp`) and Partner websites
(`partner`), set by tagged links. "Tracked links and partners" lists each
cleaned `utm_source`, `utm_medium` and `utm_campaign` combination (the top 10)
with visitors, pages viewed and accepted quote, quick enquiry and offer forms.
The site only sends lowercase slugs of up to 48 characters with no whitespace
and no six digits, even split by hyphens or underscores, so a phone number is
dropped (`src/lib/attribution.js`); the query blanks anything else before
grouping and the Worker checks every value again before it is escaped and shown.
Each row shows its source, medium and campaign, for example "Partner website
(referral)" or "Google Business Profile (organic)", so two tag sets never look
alike.

It is separate from the website build. It renders HTML on the server, sends no
JavaScript to the browser and loads no external assets.

## Privacy and access

- Each person has a private sign-in link, `/signin#<key>`. The key is after
  `#`, so browsers never send it to the server and it cannot appear in
  request logs. The sign-in page's one small script (allowed by its hash in
  the Content Security Policy) removes the key from the address bar and
  history. Tapping **Open the dashboard** posts it from the same site. Link
  previews and crawlers only ever see the empty sign-in page.
- A valid key sets a signed session cookie (`__Host-hqc_session`: HttpOnly,
  Secure, SameSite=Lax) and redirects to the dashboard. The session lasts 400
  days and is renewed once a day while the dashboard is used, so there is no
  code or password to enter on that device.
- `SIGNIN_KEYS` holds only SHA-256 hashes of the link keys, so the secret
  never contains a working link. Keys are 32 random bytes. Removing a hash
  ends every session made from that link as soon as the updated secret has
  reached Cloudflare's network; changing `SESSION_SECRET` signs everyone out.
- Sign-in and sign-out accept only a form post from this site
  (`Sec-Fetch-Site: same-origin`, or a matching `Origin` on older browsers),
  so another site cannot sign someone in as a different person or sign them
  out. `GET /signin` (the sign-in page) and `POST /signout` are the only
  routes that answer without a session.
- Every other request is checked before routing. A missing, forged, expired
  or revoked session gets a 403 page with no data. Missing or invalid
  configuration gives a 503. There is no public, health or alternate route.
- The link is a credential. Send it only to the person it is for, on their
  verified route, and ask them not to forward it. Anyone holding a link can
  sign in until it is revoked.
- Queries are fixed aggregate HogQL. The only interpolated values are the day
  count (7, 30 or 90), London dates computed by the Worker, and two fixed
  lists: the site's page allowlist, `src/data/analytics-paths.json` (bundled
  into the Worker and checked to be plain lowercase paths), and the known
  source names. Results are grouped categories, cleaned campaign slugs and
  counts; no row describes a visitor, and unknown values are shown as "Other".
- Page paths and sources are reduced to their displayed row (allowlisted path
  or "Other pages", known source or "Other") inside the query, before visitors
  are counted and the top 10 is taken. A visitor is counted once per row, and
  address variants cannot push real pages out of the list. The Worker
  sanitises the results again; two provider rows for the same displayed row
  are treated as a failure rather than added together.
- Every provider row is checked against the query's columns. A wrong shape is
  treated as a failure, never as zero activity. Figures from the last good load
  (up to 24 hours old) are shown with a notice; otherwise the page says the
  figures could not load.
- The PostHog token stays in the Worker. Pages are `private, no-store`, carry a
  strict Content Security Policy and are not indexed.
- Results are cached in memory for two minutes per period, after authentication.

## Configuration

Set these as Worker secrets (`npx wrangler secret put <NAME> --config tools/hqc-analytics-dashboard/wrangler.jsonc`):

| Name | Value |
| --- | --- |
| `SESSION_SECRET` | At least 32 random characters, used to sign session cookies |
| `SIGNIN_KEYS` | JSON object of link-key hashes to `{ "name", "email" }`, made by `signin-link.mjs` |
| `POSTHOG_QUERY_TOKEN` | A PostHog personal API key limited to project 381052 with only the `query:read` scope |

`wrangler.jsonc` keeps `workers_dev` and preview URLs off and declares no
routes, so the Worker is unreachable until an operator attaches a hostname.

## Release steps

The private files live outside the repository, in
`~/.config/hqc-analytics-dashboard/` (mode 0700) on the machine that releases.

1. Create a link for each person. The link is written only to `--out`, and
   `signin-link.mjs` locks the keys file while it changes it:
   `node tools/hqc-analytics-dashboard/signin-link.mjs add --name Pedro --email <email> --origin https://analytics.highqualityclean.co.uk --keys ~/.config/hqc-analytics-dashboard/signin-keys.json --out ~/.config/hqc-analytics-dashboard/pedro-link.txt`
2. Set the secrets and deploy:
   `npx wrangler secret put SIGNIN_KEYS --config tools/hqc-analytics-dashboard/wrangler.jsonc < ~/.config/hqc-analytics-dashboard/signin-keys.json`,
   `SESSION_SECRET` from a fresh random value (`openssl rand -base64 48`), the
   PostHog key (project 381052, `query:read` only), then
   `npx wrangler deploy --config tools/hqc-analytics-dashboard/wrangler.jsonc`.
3. The hostname is attached to the Worker as a custom domain. Make sure no
   Cloudflare Access application covers it, or Access will still ask for an
   emailed code before the Worker is reached.
4. Check that the hostname refuses a signed-out request and an unknown link,
   and that a valid link signs in, shows figures and keeps the session.

To withdraw one person, run `signin-link.mjs revoke --hash <hash> --keys ...`
and set `SIGNIN_KEYS` again. Cloudflare keeps secrets with each Worker
version, so rolling back to a version from before a revocation would bring
that link back, and it could sign in afresh even after `SESSION_SECRET` is
rotated. Every rollback deployment must therefore carry the current
`SIGNIN_KEYS`: redeploy the older code, then set `SIGNIN_KEYS` again from the
private keys file before anything else. Afterwards, check that each revoked
link is refused.

To withdraw everyone, remove the custom domain or
delete the Worker. Revoke the PostHog key in PostHog.

## Checks

```
~/.local/bin/mac-resource-guard run --light -- node --test tools/hqc-analytics-dashboard/dashboard.test.mjs
```

The tests cover the sign-in page and its script hash, sign-in posts (valid,
unknown, malformed, cross-site, oversized and key-in-URL), the session
cookie's attributes, forged, expired, tampered and revoked sessions,
daily renewal, same-origin sign-out,
configuration failures, London date windows across DST, headline form
scope, wrong provider row shapes, stale fallback, the path allowlist and
in-query path and source grouping, the Google Business Profile and partner
labels, the tracked-links query and its escaping, the always-visible booking
figures and tracking start note, the comparison wording, provider
errors, zero and truncated data, escaping, headings and layout rules. They use a mocked PostHog response; the live
query response shape needs one signed-in check after release.
