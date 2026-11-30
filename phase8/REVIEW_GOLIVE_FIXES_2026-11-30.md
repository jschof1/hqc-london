# Go-live fixes, 30 November 2026

Jack asked for two last fixes before go-live, after Pedro's WhatsApp reply of 29 November.

1. **Communal gallery.** Pedro said the supplied seating (404 px wide) and terrace (290 px) photos look soft. Until he sends the client's original files and the stairwell shots, the gallery uses the existing sharp stair-handrail image (`complex-a-1600.webp`, marked Illustrative). This image was not already shown on that page. The lounge hero is unchanged. The two small files stay in `public/images/hqc-communal/` so the originals can replace them later.
2. **Legal pages.** The amber "Staging draft" notice is removed from the Terms and Conditions and Privacy Policy pages. Pedro approved their content on 27 November. No legal wording, date or PDF changed. `scripts/verify-terms-2026-11.test.mjs` now asserts the notice is absent.

3. **No "Illustrative" anywhere.** Jack asked later the same morning that the site never says "Illustrative". All 52 visible image labels are removed (homepage, contact, quote, booking, FAQs, 404, service and location pages), and alt text no longer starts with "Illustrative:". The internal provenance flag is kept, so the "HQC work" gallery heading still appears only for confirmed HQC photos. A test now fails if any `.astro` page renders the word as a label.

## Evidence

- Source `9f7c72c5658c0db1418fdd32ac42b8f19a994d6b`, immutable preview https://844e39ac.hqc-london.pages.dev, built on the Mac mini through the resource guard. 57 targeted tests passed, including the Terms test.
- Desktop (1440 px) and mobile (390 px) checks in Ego Browser: no horizontal overflow, gallery images load at full size, no "draft" text on Terms or Privacy.
- Protected comparison: https://review.highqualityclean.co.uk/versions/?before=nov27-hqc-communal-photos-v2&after=nov30-hqc-golive-fixes&page=communal#compare (also the `terms` page). Review room commit `8d06caea12aff60dab75e6a29b298d311e37da93`. The hosted capture hashes were read back, and the earlier 34 versions were preserved unchanged.

- v2: source `ea6e65489f9661837f1af6a77816dc8cfe78c2e7`, immutable preview https://cd69247e.hqc-london.pages.dev. All 45 sitemap pages and the 404 page were fetched and contain no "illustrative" text (the previous preview's homepage had 66). Comparison: https://review.highqualityclean.co.uk/versions/?before=nov30-hqc-golive-fixes&after=nov30-hqc-golive-fixes-v2&page=home#compare (room commit `f331aeabf6ca90a605249327639ef194eee759c6`, hashes read back, earlier 35 versions preserved).

## Still open before production

- The GoHighLevel items Pedro listed on 27 November (archive "Negative Feedback Received", resolve the One-year follow-up draft, fix owner assignment and the repeat-enquiry date flag, move the No Answer reminder to 09:00) and the controlled test enquiry with Pedro.
- Swap in the client's original communal and stairwell photos when Pedro sends them.
- The Phase 8 production hold (`scripts/check-phase8-release.mjs`) remains in place.
