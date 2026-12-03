# HQC analytics

The website build configuration targets [High Quality Clean](https://eu.posthog.com/project/381052)
(project **381052**) in the **UK Trade Leads** organization on PostHog EU.
Production continues to use project **305883** until the new build is released
under the existing production release controls. Historical events remain in
project **305883**. Events collected after cutover will go to project **381052**.

PostHog Wizard 2.82.0 ran on 14 October 2026 and connected EU project **305883**.

- Dashboard: https://eu.posthog.com/project/305883/dashboard/1023988
- Original wizard report: https://eu.posthog.com/project/305883/notebooks/6005175aa3ed
- Astro setup: https://posthog.com/tutorials/astro-analytics

The reviewed implementation replaces the wizard's immediate initialization with
an SDK download after Analytics consent. Consent withdrawal stops capture and
clears PostHog persistence. Plausible uses the existing consent-aware site script. The server SDK, browser logs, error capture, automatic capture,
session replay, surveys, feature flags and person profiles are not enabled.
The original wizard report describes its generated draft, before these changes.

## Build configuration

Cloudflare Pages reads both public variables from `wrangler.toml` (production `vars`):

```
PUBLIC_POSTHOG_PROJECT_TOKEN=<High Quality Clean project 381052 public token>
PUBLIC_POSTHOG_HOST=https://eu.i.posthog.com
```

These are build-time settings; a new deployment is required after changing them.
The Wrangler file is the source of truth; dashboard variables are overridden by
this configuration. Local Astro development uses the same keys in `.env`.
Personal API keys must never appear in public settings. Only the canonical HQC
hosts can collect PostHog events. Pages previews do not send PostHog events.
Plausible has a separate dataset for the named staging hostname.

## Events and limits

Pageviews, phone/WhatsApp clicks, named primary and secondary calls to action, service selection, quote route
selection and successful API responses for quote, contact, quick enquiry,
introductory offer and feedback forms are measured. Rating and Google review
clicks describe the existing feedback journey; they do not prove a posted review.
An accepted form response does not prove CRM delivery or a completed booking.
Production Plausible maps consented clicks and enquiry receipts onto the existing Website goals, with one event per interaction. The staging dataset keeps the detailed event names.

The expanded tracking sends `hqc_interaction` events alongside the existing
named events. Use the `interaction` property to build reports from these signals:

| Question | Signals and dimensions |
| --- | --- |
| Where did visits come from? | Break down `$pageview` by `acquisition_source` and `$pathname`. A source is a known referral category (`google`, `bing`, `facebook`, `instagram`, `linkedin`), or unattributed. |
| Where do visitors stop enquiring? | Compare `form_started`, `form_attempted` and `form_receipt`. Filter by form, route and chosen service. |
| What makes an enquiry difficult? | Break down `form_step`, `form_validation`, `form_error` and `form_abandoned` by step and reason where present. |
| What prompts action? | Compare quote routes, service selection, calls to action, booking page views, Launch27 fallback clicks, offers, FAQ opens and engagement milestones. |

Use one receipt series per report. The same accepted website submission can
produce an existing named event and an `hqc_interaction` receipt. Use CRM and
Launch27 records to measure confirmed enquiries, completed bookings and payments.

`acquisition_source` uses the first landing referrer or `utm_source` kept in
this tab after analytics consent. Later events retain the same category. If
storage is unavailable, it uses a recognised referrer from the current page.
Only the fixed category is sent. Unknown sources are reported as `unattributed`.

Only allowlisted technical properties, known page paths and fixed categories
are sent. Raw referrers, query strings, fragments, campaign identifiers, person
properties and form contents are removed. Events generated after consent may
briefly wait for the SDK. Rejecting or withdrawing consent clears that queue.

## Client dashboard

`tools/hqc-analytics-dashboard` is a separate Cloudflare Worker that shows
aggregate project **381052** figures behind Cloudflare Access. See its README
for deployment and access setup.

## Verification and rollback

Run `npm run test:forms`, `npm run test:analytics`, and `npm run build`.
Browser checks cover initial/rejected consent, accept/withdraw/reaccept, navigation,
duplicate capture, URL/property filtering, previews, SDK failure and form success.
Use mocked form endpoints for tests; do not create real customer enquiries.
Verify that the compiled preview uses the configured public project token and
EU ingestion host. After release, verify a consented event in project **381052**
from the canonical production hostname.

To disable collection, remove the public token from the Wrangler production variables
and deploy again, or revert the integration commits. Existing form webhooks and
Plausible work independently of PostHog.
