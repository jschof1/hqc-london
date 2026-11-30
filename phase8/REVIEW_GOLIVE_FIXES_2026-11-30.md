# Go-live fixes, 30 November 2026

Jack asked for two last fixes before go-live, after Pedro's WhatsApp reply of 29 November.

1. **Communal gallery.** Pedro said the supplied seating (404 px wide) and terrace (290 px) photos look soft. Until he sends the client's original files and the stairwell shots, the gallery uses the existing sharp stair-handrail image (`complex-a-1600.webp`, marked Illustrative). This image was not already shown on that page. The lounge hero is unchanged. The two small files stay in `public/images/hqc-communal/` so the originals can replace them later.
2. **Legal pages.** The amber "Staging draft" notice is removed from the Terms and Conditions and Privacy Policy pages. Pedro approved their content on 27 November. No legal wording, date or PDF changed. `scripts/verify-terms-2026-11.test.mjs` now asserts the notice is absent.

## Evidence

- Source `9f7c72c5658c0db1418fdd32ac42b8f19a994d6b`, immutable preview https://844e39ac.hqc-london.pages.dev, built on the Mac mini through the resource guard. 57 targeted tests passed, including the Terms test.
- Desktop (1440 px) and mobile (390 px) checks in Ego Browser: no horizontal overflow, gallery images load at full size, no "draft" text on Terms or Privacy.
- Protected comparison: https://review.highqualityclean.co.uk/versions/?before=nov27-hqc-communal-photos-v2&after=nov30-hqc-golive-fixes&page=communal#compare (also the `terms` page). Review room commit `8d06caea12aff60dab75e6a29b298d311e37da93`. The hosted capture hashes were read back, and the earlier 34 versions were preserved unchanged.

## Still open before production

- The GoHighLevel items Pedro listed on 27 November (archive "Negative Feedback Received", resolve the One-year follow-up draft, fix owner assignment and the repeat-enquiry date flag, move the No Answer reminder to 09:00) and the controlled test enquiry with Pedro.
- Swap in the client's original communal and stairwell photos when Pedro sends them.
- The Phase 8 production hold (`scripts/check-phase8-release.mjs`) remains in place.
