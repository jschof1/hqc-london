# HQC analytics dashboard

A small Cloudflare Worker that shows High Quality Clean's website figures from
PostHog EU project **381052**: visitors and pages viewed, daily trend, sources,
most viewed pages, the enquiry journey (started, sent, accepted by the website), form problems,
and calls, clicks and booking interest for the last 7, 30 or 90 London calendar
days, compared with the same number of days before. The current period
includes today so far; the earlier period is complete, and the page says so.

Headline enquiries count only the quote, quick enquiry and introductory offer
forms. Other forms are listed separately. Enquiry journey and action figures are
event counts, not people, so the page shows no conversion percentages.

It is separate from the website build. It renders HTML on the server, sends no
JavaScript to the browser and loads no external assets.

## Privacy and access

- Every request is checked before routing. The Worker verifies the Cloudflare
  Access token in `Cf-Access-Jwt-Assertion`: RS256 signature against the
  team's published keys, issuer, application audience, expiry, not-before and
  an email allowlist. Anything missing or invalid gets a 403 page with no data.
  Missing configuration or unreachable signing keys give a 503. There is no
  public, health or alternate route.
- Queries are fixed aggregate HogQL. The only interpolated values are the day
  count (7, 30 or 90), London dates computed by the Worker, and two fixed
  lists: the site's page allowlist, `src/data/analytics-paths.json` (bundled
  into the Worker and checked to be plain lowercase paths), and the known
  source names. Results are grouped categories and counts; no row describes a
  visitor, and unknown values are shown as "Other".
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
| `ACCESS_TEAM_DOMAIN` | The Zero Trust team domain, for example `<team>.cloudflareaccess.com` |
| `ACCESS_AUD` | The Access application's Audience (AUD) tag |
| `ALLOWED_EMAILS` | Comma-separated email addresses allowed to view the dashboard |
| `POSTHOG_QUERY_TOKEN` | A PostHog personal API key limited to project 381052 with only the `query:read` scope |

`wrangler.jsonc` keeps `workers_dev` and preview URLs off and declares no
routes, so the Worker is unreachable until an operator attaches a hostname.

## Release steps

1. In Cloudflare Zero Trust, create a self-hosted Access application for the
   chosen hostname with an Allow policy for the same emails as `ALLOWED_EMAILS`.
   Copy its AUD tag.
2. Create the PostHog key (project 381052, `query:read` only).
3. Set the four secrets, then deploy:
   `npx wrangler deploy --config tools/hqc-analytics-dashboard/wrangler.jsonc`
4. Only after the Access application exists, attach the hostname to the Worker
   as a custom domain in the Cloudflare dashboard.
5. Check that the hostname redirects to Access sign-in when signed out, shows
   figures when signed in with an allowed email, and refuses another email.

To withdraw access, remove the custom domain or delete the Worker. Revoke the
PostHog key in PostHog.

## Checks

```
~/.local/bin/mac-resource-guard run --light -- node --test tools/hqc-analytics-dashboard/dashboard.test.mjs
```

The tests cover valid, forged, expired and wrong-claim tokens, configuration
and signing-key failures, London date windows across DST, headline form
scope, wrong provider row shapes, stale fallback, the path allowlist and
in-query path and source grouping, the comparison wording, provider
errors, zero and truncated data, escaping, headings and layout rules. They use a mocked PostHog response; the live
query response shape needs one signed-in check after release.
