# High Quality Clean — Brand Applications Guide

> Practical specifications for applying High Quality Clean branding across web apps, dashboards, PDFs, pitch decks, emails, social graphics, and print collateral.

---

## 1. Quick-Start CSS Token Block (Copy-Paste for Any HTML / App / Report)

Use this standalone token block for external HTML pages, internal tools, client portals, and HTML-to-PDF documents:

```css
:root {
  /* Grounds */
  --hqc-midnight: #0e2a31;
  --hqc-night: #091f25;
  --hqc-navy: #18363c;
  --hqc-dark-card: #16363e;
  --hqc-porcelain: #f7f5ef;
  --hqc-mist: #f5f2eb;
  --hqc-white: #ffffff;

  /* Text */
  --hqc-ink: #14272c;
  --hqc-slate: #52656a;

  /* Accents */
  --hqc-copper: #d1a467;
  --hqc-gold: #cda76b;
  --hqc-copper-ink: #805d2e;

  /* Borders & Rules */
  --hqc-rule-light: rgb(14 42 49 / 0.12);
  --hqc-rule-dark: rgb(255 255 255 / 0.12);
  --hqc-rule-copper: rgb(209 164 103 / 0.35);

  /* Typography */
  --hqc-font-serif: "Cormorant Garamond", "Iowan Old Style", Georgia, serif;
  --hqc-font-sans: "Manrope", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  --hqc-font-mono: ui-monospace, SFMono-Regular, Menlo, monospace;

  /* Radii & Motion */
  --hqc-radius-lg: 1.25rem;
  --hqc-radius-md: 0.75rem;
  --hqc-radius-pill: 9999px;
  --hqc-ease: cubic-bezier(0.16, 1, 0.3, 1);
}
```

---

## 2. Client Portals & Analytics Dashboards

When building dashboards, reporting portals, or operational web apps for HQC:

- **Top bar:** Solid `--hqc-midnight` (`#0e2a31`) header with a `3px`–`4px` `--hqc-copper` (`#d1a467`) bottom rule and white text. Use `hqc-logo-horizontal-flat-gold.svg` or crisp uppercase brand label.
- **Page canvas:** `--hqc-porcelain` (`#f7f5ef`) background with crisp `#ffffff` cards bordered by `1px solid var(--hqc-rule-light)`.
- **Typography:** `Cormorant Garamond` (or serif fallback in zero-external-request CSP environments) for page titles, section titles, and headline KPI figures; `Manrope` (or system sans) for tables, filters, and labels.
- **Numbers & tables:** Always apply `font-variant-numeric: tabular-nums` and right-align numeric columns.
- **Primary action buttons:** `--hqc-copper` (`#d1a467`) fill with `--hqc-midnight` (`#0e2a31`) bold text, `min-height: 44px`, pill or `0.5rem` radius.
- **Charts & bars:** Use `--hqc-midnight` (`#0e2a31`) or `--hqc-navy` (`#18363c`) as the primary series, `--hqc-copper` (`#d1a467`) as the secondary/highlight series, and `--hqc-mist` (`#f5f2eb`) for tracks. Never use rainbow palettes.
- **Dark mode (when supported):** Canvas `--hqc-night` (`#091f25`), card surface `--hqc-midnight` (`#0e2a31`) or `--hqc-dark-card` (`#16363e`), text `#f7f5ef`, accent `--hqc-copper` (`#d1a467`).

---

## 3. Proposals, Pitch Decks & PDFs

### Cover Page / Title Slide
- **Background:** Full-bleed `--hqc-midnight` (`#0e2a31`) or split 52/48 Midnight + high-resolution London interior photo.
- **Logo:** `hqc-logo-stacked-flat-gold.svg` (centred or top-left) or `hqc-logo-horizontal-flat-gold.svg` (top-left).
- **Hierarchy:**
  - Eyebrow kicker in `--hqc-copper` (`10–11pt` Manrope Bold, uppercase, `+18%` tracking)
  - Document title in `Cormorant Garamond` Medium (`36–48pt` white, optional key phrase in italic Copper)
  - Client name / date / prepared-by metadata at bottom separated by a `1px` Copper hairline (`rgb(209 164 103 / 0.35)`).

### Interior Pages / Content Slides
- **Background:** `--hqc-porcelain` (`#f7f5ef`) or `#ffffff` (white is preferred for print-heavy PDFs to save ink).
- **Running header:** Subtle `0.75px` light hairline (`rgb(14 42 49 / 0.12)`), section label in `--hqc-copper-ink` (`#805d2e`), page number on right.
- **Section dividers:** Full-bleed `--hqc-midnight` slide with oversized `01`, `02`, `03` in `Cormorant Garamond` Copper.
- **Tables & scopes of work:** Midnight header row with white text, alternating `#ffffff` and `--hqc-porcelain` rows, `1px` subtle dividers.
- **Closing slide / Contact page:** `--hqc-night` (`#091f25`) ground, stacked flat gold logo, `"Cleaning Defined by the Outcome"`, and canonical contact block (`020 8870 3925`, `sales@highqualityclean.co.uk`, `highqualityclean.co.uk`, `9 Swanage Road, London SW18 2DZ`).

### Print & PDF Margins
- A4 portrait (`210mm × 297mm`) with `18mm–20mm` margins; 16:9 decks (`1920 × 1080` / `13.333in × 7.5in`) with `64px`–`80px` safe margins.
- Always include `@media print` rules that preserve crisp contrast and avoid page breaks inside cards or table rows (`break-inside: avoid`).

---

## 4. Emails & Client Communications (HTML Templates)

- **Canvas:** `--hqc-porcelain` (`#f7f5ef`) outer background; `600px` max-width `#ffffff` inner card.
- **Header:** Solid `--hqc-midnight` (`#0e2a31`) banner (`padding: 28px 32px`) containing `hqc-logo-horizontal-flat-gold.png` (PNG, never SVG, for broad email client compatibility) with a `2px` `--hqc-copper` bottom border.
- **Typography:** Serif headings (`Georgia, "Times New Roman", serif` fallback if web fonts are blocked) in `#0e2a31`; body copy in `15px–16px` sans-serif (`Manrope, -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif`) in `#14272c`, line-height `1.6`.
- **CTA Button:** Solid `#d1a467` background, `#0e2a31` bold text, `border-radius: 999px` (or `6px` for Outlook VML), `padding: 14px 28px`.
- **Footer:** `--hqc-night` (`#091f25`) or `--hqc-mist` (`#f5f2eb`) with landline `020 8870 3925`, `sales@highqualityclean.co.uk`, `9 Swanage Road, London SW18 2DZ`, and VAT `519 1014 22`.

---

## 5. Social Media & Google Business Profile Graphics

- **Formats:** `1080 × 1080` (square), `1080 × 1350` (portrait feed), `1200 × 900` (Google Business Profile).
- **Composition patterns:**
  1. **Split Architectural Frame:** Top 60% clean London interior photograph; bottom 40% solid `--hqc-midnight` panel with Copper eyebrow, `Cormorant Garamond` headline, and `hqc-monogram-flat-gold.svg` in the corner.
  2. **Quote / Review Card:** Solid `--hqc-midnight` or `--hqc-porcelain` canvas, 5 Copper stars (`★★★★★`), verbatim client review from `src/data/google-reviews.json` in `Cormorant Garamond`, reviewer first name + last initial, and `hqc-logo-horizontal-flat-gold.svg` at the base.
  3. **Editorial Checklist / Scope Post:** `--hqc-porcelain` ground, Midnight headline, numbered Copper-Ink items (`01`–`04`) separated by `1px` light hairlines.
- **Visual restraint:** Maximum 1 focal photograph and 2 text levels per graphic. No busy badges, starbursts, or neon overlays.

---

## 6. Print Collateral (Business Cards, Flyers, Vehicle & Uniform Notes)

- **Primary Print Colours (CMYK approximations—confirm with printer proofs):**
  - Midnight `#0e2a31` → approx `C88 M45 Y42 K68` (matte uncoated or soft-touch laminate)
  - Porcelain `#f7f5ef` → warm uncoated off-white stock (`350–400gsm`)
  - Copper / Gold `#d1a467` → matte gold foil stamp or Pantone 871 C / warm metallic ink; CMYK fallback `C15 M32 Y65 K5`
- **Business Cards (85mm × 55mm UK standard):**
  - Front: Solid Midnight (`#0e2a31`) with centred `hqc-logo-stacked-flat-gold.svg` (gold foil preferred).
  - Back: Porcelain (`#f7f5ef`) or Midnight with Name (`Cormorant Garamond`), Title (`Manrope` uppercase tracked Copper-Ink/Copper), and canonical contact block (`020 8870 3925`, `sales@highqualityclean.co.uk`, `highqualityclean.co.uk`).
- **Flyers & Door Drops (A5):**
  - Lead with one clear architectural photo and one specific outcome (e.g., *Move-In Reset™* or *Communal Area Cleaning*), never a wall of cluttered bullet points.
  - Keep `3mm` bleed and `5mm` internal safe margin.

---

## 7. Asset Quick Reference

All master brand files live in `public/images/brand/`:

- `public/images/brand/hqc-logo-header-3d.svg` — Web header (dark ground)
- `public/images/brand/hqc-monogram-3d.webp` — Compact web header (dark ground)
- `public/images/brand/hqc-logo-horizontal-flat-gold.svg` — Vector horizontal lockup (decks, PDFs, apps)
- `public/images/brand/hqc-logo-horizontal-flat-gold.png` — Raster horizontal lockup (emails, schema, legacy tools)
- `public/images/brand/hqc-logo-stacked-flat-gold.svg` — Stacked crest with "Est. 2021 London" (covers, footers, print)
- `public/images/brand/hqc-monogram-flat-gold.svg` — Standalone monogram stamp
- `public/images/brand/hqc-app-icon-512.png` — High-res square app icon
