# Chat widget and indexing readiness, 1 December 2026

Request (Jack, 1 December 2026): keep the GoHighLevel chat widget on the site, and make sure everything is ready to be indexed with all SEO settings in place. Baseline: `main` at 55a1291 (merged PR 19). Scope packet: `revisions/current.json`.

## Chat widget (C01)

- **Widget ID.** `696e24618d6c38f8cfb1c78f` is the only ID in the repository history (added 21 January 2026, removed 21 September 2026 in 618ff41 pending consent controls). The current production site does not load it. On 1 December a local harness loaded LeadConnector's public config for this ID (`services.leadconnectorhq.com/chat-widget/public/config/696e24618d6c38f8cfb1c78f`). Its storage keys name GHL location `Hdye2dupQT03NHLQbGTd`, HQC's location. The widget shows HQC's avatar and "Drop us a message" form.
- **What it does on load.** It starts a LeadConnector attribution session (`attribution_service/user_session_v3/create_session`) and a geolocation lookup. It sets `_ga` and `_fbp` cookies on `.leadconnectorhq.com`, and first-party storage keys that contain the location ID or start with `lead-connecter-text-widget`.
- **Consent.** Because it measures analytics and advertising, `src/scripts/chat-widget.js` loads it only after the visitor has saved consent to both **Analytics** and **Advertising** (Accept All does this). If the in-page choice says either is off, for example because saving failed, the widget stays off.
- **Withdrawal.** When either category is withdrawn, the script removes the first-party chat keys from local and session storage. If the widget was loaded, the page reloads so no LeadConnector code keeps running.
- **Who writes preferences.** Page load and other-tab (`storage`) updates only read the shared preference. Another tab's in-page copy may be stale, so only the stored value counts there. The one write is for an explicit withdrawal in this tab whose save failed while an older grant is still stored. In that case the script removes the stale grant and sets a `hqc:chat-withdrawn` marker for the tab, so a reload cannot revive it. If nothing can be stored at all, the widget's element and loader are removed in place. A later acceptance that saves, in this tab or another, lifts the marker. After an in-place removal it reloads so the widget starts cleanly. Accepting again writes the same saved JSON, and browsers fire no `storage` event for an unchanged value. So a successful acceptance also posts a constant `granted` message on the same-origin `BroadcastChannel` `hqc:chat-consent` (no identifiers or preferences), and other tabs re-read the stored value. Browsers without `BroadcastChannel` catch up on the next navigation.
- **Third-party cookies.** Stale chat keys are cleared on every page view without consent. Cookies on `.leadconnectorhq.com` are third-party and the website cannot delete them. The visitor's browser controls them.
- **No-send previews.** The widget loads only on `highqualityclean.co.uk` and `www.highqualityclean.co.uk`. The `pages.dev` production alias, preview deployments and local builds never load it, so a preview cannot send a live chat to GHL.
- **Phones.** The July rule that hid the whole widget below 640px is removed. Phones now show only the 58px launcher in the bottom-right corner. The automatic welcome card, which covered most of a phone screen, is hidden by a style added inside the widget's open shadow root. A body observer finds the element, including replacements. A backing-off retry (250 ms up to 2 s) waits for its shadow root, because attaching one is not a DOM mutation, and runs only while the element lacks one. An observer on the root re-applies the style after re-renders. There is no overall time limit. Tapping the launcher opens the chat form as GHL configures it. Desktop keeps its GHL-configured welcome card.
- **Verified in Ego Browser** at 390×844 and 1332px using the real module and the production hostname simulated in a local harness. Before consent: no loader, no LeadConnector requests. After Accept All: the launcher appeared on phones with no welcome card, and the form opened on tap. Withdrawing Advertising reloaded the page with no widget, no loader, no LeadConnector requests and no chat keys. After the phone style was removed by hand, it was re-applied. With two real tabs, accepting again with identical saved JSON in one tab restored a tab whose withdrawal had failed to save. Accepting in one loaded the styled widget in the other without changing the saved grant, and withdrawing in one reloaded both with no widget. With `localStorage.setItem` forced to throw, a withdrawal reloaded the page with the stale grant removed, the marker set and no widget. No message was sent.
- **GHL setting for Jack.** The widget's own form shows a pre-ticked "By submitting you agree to receive SMS or e-mails" box. That is set in GHL, not in this repository.

## Indexing audit (C02)

Audited: the candidate build (45 sitemap URLs served locally) and production (`highqualityclean.co.uk`, 1 December, 15:40 GMT).

What was already correct and is preserved:

- All 45 sitemap URLs return 200, with a self-referencing lowercase non-www HTTPS trailing-slash canonical, one `h1` and valid JSON-LD. There are no duplicate titles or descriptions, and every internal link returns 200.
- `robots.txt` allows crawling and names the sitemap. `/sitemap.xml` 301s to `/sitemap-0.xml`, and the sitemap index and child are served as `application/xml`.
- Previews built from non-`main` branches render `noindex`, and the middleware adds `X-Robots-Tag: noindex` to server-rendered responses on non-production hosts.
- The 11 priority targets from `SEO_ACCEPTANCE_2026-10-02.md` are in the sitemap, and the four legacy aliases keep direct 301s. `scripts/verify-seo-indexing.test.mjs` now guards both.

Fixed:

1. **Static pages on `hqc-london.pages.dev` were indexable.** The production alias served prerendered pages (for example `/about-high-quality-clean/` and `/locations/surrey/hersham/`) with `index, follow` and no `X-Robots-Tag`, because static assets bypass the middleware. `public/_headers` now sends `X-Robots-Tag: noindex` for `https://:project.pages.dev/*` and `https://:version.:project.pages.dev/*`, following Cloudflare's Pages headers guidance. The custom domain is unaffected.
2. **The 404 page said `index, follow`.** It now says `noindex, follow`. The HTTP status was already 404.

Found, but outside this repository (for Jack):

- **`www.highqualityclean.co.uk` returns 200 for static pages instead of redirecting to the apex.** Canonicals point to the apex, so Google should consolidate, but a Cloudflare Redirect Rule (www to apex, 301, keep path and query) is the proper fix. It is a zone setting, so it was not changed here.
- **Cloudflare's managed `robots.txt` block** sits in front of the repository's rules. It allows search crawlers and blocks AI training crawlers, as well as `GoogleOther`, `Baiduspider` and `PetalBot`. This does not affect Google Search indexing.
- **Cloudflare Email Obfuscation** rewrites `mailto:` links to `/cdn-cgi/l/email-protection`, which crawlers see as a 404 link. It is harmless for indexing and a zone setting.
- **Meta description lengths.** Ten descriptions run 166–183 characters, and production's privacy policy description is 42 characters. These are copy, so they were left unchanged.
- The Search Console checks (sitemap status and live URL inspection) are handled by the parent thread.

## Remaining gates

The production release stays behind the Phase 8 guard: booking and payment evidence and Pedro's sign-off. After a release, confirm on production: the widget appears only after Accept All, withdrawal removes it, `hqc-london.pages.dev` sends `X-Robots-Tag: noindex`, and the apex domain does not.
