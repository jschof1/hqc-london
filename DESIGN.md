# Design System: High Quality Clean (HQC)

> Single source of truth for designing, styling, and authoring digital and print deliverables for **High Quality Clean Ltd** (`https://highqualityclean.co.uk`).

---

## 1. Visual Theme & Atmosphere

High Quality Clean is a founder-led London cleaning company serving managed properties, commercial workplaces, private homes, and complex projects. Its visual language communicates **calm, architectural reliability** rather than budget domestic cleaning or flashy luxury clichés.

- **Aesthetic direction:** Editorial British hospitality and prime London property stewardship. Composed, measured, unhurried, and concrete.
- **Core brand promise:** *Cleaning Defined by the Outcome.*
- **Surface philosophy:** Warm porcelain (`#f7f5ef`) and crisp white (`#ffffff`) editorial grounds alternating rhythmically with deep maritime teal-midnight (`#0e2a31`) and night (`#091f25`) bands, punctuated by brushed copper/gold (`#d1a467`) and accessible bronze ink (`#805d2e`).
- **Clarity rule:** Photographs carry emotional atmosphere; readability comes from flat tints (`rgb(14 42 49 / 0.8)`) and solid panels—**never** decorative gradients, glassmorphic rainbow glows, or noisy textures.
- **Density & rhythm:** Generous architectural whitespace (`max-width: 1440px`, section padding `5rem` to `7rem`), 1px hairline rules, and varied chapter compositions so adjacent sections never repeat the same layout.

---

## 2. Calibrated Colour System

All colours derive from the live `@theme` tokens in `src/styles/global.css`. Never substitute pure black (`#000000`), cool slate greys, or neon accents.

### Core Palette

| Token | Hex | RGB | Functional Role |
| :--- | :--- | :--- | :--- |
| `--color-midnight` | `#0e2a31` | `14 42 49` | Primary dark ground (header, heroes, dark bands), primary display headings on light grounds, text inside Copper buttons |
| `--color-night` | `#091f25` | `9 31 37` | Deepest dark ground (footer, closing bands, high-contrast dark anchors) |
| `--color-navy` | `#18363c` | `24 54 60` | Elevated dark surface (dropdown menus, media fallbacks, dark secondary panels) |
| Dark Card Surface | `#16363e` | `22 54 62` | Raised cards and FAQ panels sitting on `--color-midnight` |
| `--color-porcelain` | `#f7f5ef` | `247 245 239` | Primary warm light page canvas |
| `--color-mist` | `#f5f2eb` | `245 242 235` | Secondary warm neutral surface (alternating sections, disabled inputs) |
| Pure White | `#ffffff` | `255 255 255` | Elevated cards, form panels, fact bars, alternating clean bands |
| `--color-ink` | `#14272c` | `20 39 44` | Primary body copy on light surfaces |
| `--color-slate` | `#52656a` | `82 101 106` | Secondary body copy, captions, helper copy on light surfaces |
| `--color-copper` | `#d1a467` | `209 164 103` | Primary warm accent: primary CTA pills, dark-ground eyebrow kickers, hero italic emphasis, progress bar, active indicators |
| `--color-gold` | `#cda76b` | `205 167 107` | Secondary warm metallic accent: dark-ground link hovers, gallery frames, before/after handles, dropdown borders |
| `--color-copper-ink` | `#805d2e` | `128 93 46` | **Accessible text accent on light surfaces** (`#ffffff` / `#f7f5ef`): eyebrow kickers, clause numbers, bullets, checkbox accent |

### Hairlines, Overlays & Contrast Rules

- **Light hairlines:** `rgb(14 42 49 / 0.10)` to `rgb(14 42 49 / 0.12)`
- **Dark hairlines:** `rgb(255 255 255 / 0.12)` or copper rule `rgb(209 164 103 / 0.35)`
- **Dark body copy on Midnight/Night:** `rgb(255 255 255 / 0.80)` to `0.85` for lead copy; `rgb(255 255 255 / 0.65)` to `0.72` for muted meta
- **Image scrim overlay:** Flat `rgb(14 42 49 / 0.80)` to `0.85` (never multicolour gradients)
- **Strict contrast rule:** Never use `--color-copper` (`#d1a467`) or `--color-gold` (`#cda76b`) for body or eyebrow text on light backgrounds. Always use `--color-copper-ink` (`#805d2e`) on white or porcelain.

---

## 3. Typography Architecture

HQC pairs a refined editorial serif for authority with a clean geometric-humanist sans-serif for legibility and operational clarity.

### Font Stacks

- **Display / Headings:** `"Cormorant Garamond", serif` — weights `500` (default display) and `600` (emphasis)
  - *Offline / Email / System fallback:* `"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif`
- **Body / UI / Navigation:** `"Manrope", sans-serif` — weights `400` (body), `500` (sub-labels), `600` (strong UI), `700` (buttons, kickers, form labels)
  - *Offline / Email / System fallback:* `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`
- **Tabular figures (dashboards, pricing, tables):** `font-variant-numeric: tabular-nums`

### Type Scale & Rules

| Role | Font | Size | Weight | Line Height | Tracking | Colour (Light / Dark) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| Hero H1 | Cormorant Garamond | `clamp(2.45rem, 8.5cqi, 4.4rem)` | `500` | `0.98–1.02` | `-0.03em` to `-0.035em` | `#0e2a31` / `#ffffff` (`<em>` in `#d1a467`) |
| Section Title (H2) | Cormorant Garamond | `2.25rem` → `3.75rem` (`text-4xl md:text-6xl`) | `500` | `1.02` | `-0.025em` | `#0e2a31` / `#ffffff` |
| Card / Sub-heading (H3) | Cormorant Garamond | `1.45rem` → `2rem` | `500` | `1.15–1.2` | `-0.015em` | `#0e2a31` / `#ffffff` |
| Eyebrow / Meta Kicker | Manrope | `0.72rem–0.78rem` (`11px–12px`) | `700` | `1.5` | `0.18em–0.22em` (UPPERCASE) | `#805d2e` / `#d1a467` |
| Lead Paragraph | Manrope | `1.05rem–1.15rem` | `400` | `1.6–1.75` | `0` | `#52656a` / `white/82` |
| Body Copy | Manrope | `0.95rem–1rem` | `400` | `1.6–1.75` | `0` | `#14272c` / `white/78` |
| Button Label | Manrope | `0.875rem` (`14px`) | `700` | `1` | `0` | `#0e2a31` on Copper / `#ffffff` on Midnight |

- Apply `text-wrap: balance` to `h1`, `h2`, and `h3`.
- Keep reading measure constrained (`max-width: 34rem–36rem` for leads, `72ch` for long-form legal/editorial copy).
- List items in marketing copy render without trailing semicolons or full stops.

---

## 4. Logo & Identity Marks

Approved brand marks live in `public/images/brand/`:

| Asset | File | Use Case |
| :--- | :--- | :--- |
| **3D Header Lockup** | `public/images/brand/hqc-logo-header-3d.svg` | Primary website header on `--color-midnight` (mobile/tablet + `xl` desktop) |
| **3D Monogram** | `public/images/brand/hqc-monogram-3d.webp` | Tight navigation breakpoints (`lg` to `xl`) on dark grounds |
| **Horizontal Flat Gold (SVG/PNG)** | `public/images/brand/hqc-logo-horizontal-flat-gold.svg` / `.png` | Documents, slide headers, email signatures, structured data (`schema.org` logo), clean single-colour lockups |
| **Stacked Flat Gold Crest** | `public/images/brand/hqc-logo-stacked-flat-gold.svg` | Footers, proposal/PDF cover pages, print letterheads, closing slides ("Est. 2021 London") |
| **Flat Gold Monogram** | `public/images/brand/hqc-monogram-flat-gold.svg` | Badges, document footers, subtle watermarks, social avatars |
| **App Icons** | `public/images/brand/hqc-app-icon-192.png`, `hqc-app-icon-512.png` | Web manifest, favicons, internal tools |

**Logo rules:**
- Prefer dark grounds (`#0e2a31` or `#091f25`) for gold/copper marks. On white or porcelain print/documents, place the gold logo inside a Midnight header band or use a high-contrast dark lockup treatment.
- Maintain clear space around the mark equal to at least the height of the `H` monogram.
- Never stretch, skew, outline, add drop shadows to, or recolour the logo outside the approved palette.

---

## 5. Layout & Grid Architecture

- **Container shell:** `max-width: 1440px`, centered, horizontal gutters `--hm-gutter`: `1.25rem` (mobile), `2rem` (`>= 640px`), `3.5rem` (`>= 1024px`).
- **Full-bleed alignment edge:** `--hm-edge: max(var(--hm-gutter), calc((100vw - 1440px) / 2 + var(--hm-gutter)))` so split-screen heroes and edge-to-edge photos align seamlessly with the 1440px text column.
- **Section vertical rhythm:** `py-20` (`5rem`) on mobile, `md:py-28` (`7rem`) on desktop; compact utility sections `clamp(3.5rem, 7vw, 6rem)`.
- **Hero architecture:** Asymmetric 52/48 desktop split (`minmax(0, 52fr) minmax(0, 48fr)`) on `--color-midnight` with copy on the left and full-bleed photography on the right. On mobile, photography leads above copy (`order: -1`).
- **Chapter variety:** Alternate grounds (`Midnight` → `White` → `Porcelain` → `Midnight` → `Night`) and compositions (split photo, full-bleed stage with floating white panel, 3-route editorial grid, centered proof strip).
- **Border radii:**
  - Buttons / Pills / Chips: `9999px` (`rounded-full`)
  - Large cards / Form panels / Image frames: `1.25rem` (`--radius-xl2`)
  - Secondary cards / Route tabs / Gallery items: `1rem`
  - Form inputs / Dropdowns: `0.75rem`

---

## 6. Component Specifications

### Buttons & Actions
- **Base (`.button`):** Pill (`rounded-full`), `min-height: 3.25rem` (`min-h-13`, always `>= 44px` touch target), `px-7 py-3.5`, `text-sm font-bold`, `gap-3`.
- **Primary (`.button-primary`):** Background `--color-copper` (`#d1a467`), text `--color-midnight` (`#0e2a31`). Hover: `translateY(-2px)`, background `#ffffff`.
- **Ghost on Dark (`.button-ghost`):** `border: 1px solid rgb(255 255 255 / 0.4)`, `bg-white/5`, text `#ffffff`, backdrop-blur. Hover: copper border and text.
- **Dark on Light (`.button-dark`):** Background `--color-midnight`, text `#ffffff`. Hover: `translateY(-2px)`, inverted or softened border.
- **Editorial CTA Link (`.hm-cta-link`):** Inline text link paired with a `1.75rem` circular arrow chip (`→`) outlined in `rgb(209 164 103 / 0.45)` that fills Copper on hover.

### Cards & Panels
- **Light card:** White (`#ffffff`) or Porcelain (`#f7f5ef`), `1px solid rgb(14 42 49 / 0.10)`, `rounded-[1.25rem]`. Hover lift: `translateY(-4px)` with Midnight-tinted shadow (`0 26px 60px -40px rgb(14 42 49 / 0.50)`).
- **Dark card:** `#16363e` or `--color-navy` (`#18363c`), `1px solid rgb(209 164 103 / 0.35)`.
- **Numbered Editorial Headers:** Pair uppercase Manrope eyebrow on the left with a `Cormorant Garamond` ordinal (`01`, `02`, `03`) in `--color-copper-ink` (light) or `--color-copper` (dark).

### Forms & Accessibility
- **Inputs:** White fill, `1px solid rgb(14 42 49 / 0.20)`, `border-radius: 0.75rem`, `padding: 0.85rem 1rem`, text `--color-midnight`.
- **Focus ring:** Global `:focus-visible` uses `3px solid var(--color-midnight)` with `3px` offset and white halo (`0 0 0 6px white`); form inputs focus with `--color-copper-ink` border and `0 0 0 3px rgb(209 164 103 / 0.35)`.
- **Selected route tabs:** Transition from white card to `--color-midnight` fill with `--color-copper` border and white text.

---

## 7. Motion & Interaction Language

- **Curves:**
  - Primary deceleration: `--hm-ease: cubic-bezier(0.16, 1, 0.3, 1)` (ease-out-expo)
  - Soft opacity/fade: `--hm-ease-soft: cubic-bezier(0.25, 1, 0.5, 1)` (ease-out-quart)
- **Strict GPU-only animation:** Animate `transform` and `opacity` only. Never animate layout properties (`top`, `left`, `width`, `height`).
- **Progressive enhancement:** Reveal hidden states only apply under `html.hqc-motion` (added before first paint when JS is enabled and reduced motion is off). Without JS, everything renders visibly.
- **Signature reveals:**
  - Text/block reveal: `translate3d(0, 20px, 0)` → `none` (`0.7s–0.9s`).
  - Image clip-wipe: A solid porcelain/midnight cover pseudo-element scales away (`scaleY(0)`) over `1.1s` while the photograph gently settles from `scale(1.08)` to `1.0` over `1.6s`.
  - Scroll progress bar: `2px` Copper line pinned beneath the fixed header.
- **Reduced motion:** Honour `@media (prefers-reduced-motion: reduce)` by disabling transforms/transitions and capping view transitions at `150ms`.

---

## 8. Strict Anti-Patterns (Never Do)

1. **No decorative gradients:** Never use gold-to-yellow text gradients, purple/blue neon glows, or gradient card fills.
2. **No pure black (`#000000`) or cool generic greys:** Always tint darks toward Midnight (`#0e2a31`) / Night (`#091f25`) and lights toward Porcelain (`#f7f5ef`) / Mist (`#f5f2eb`).
3. **No `Inter` font:** Use `Manrope` (with system sans fallback only where web fonts are unavailable).
4. **No low-contrast gold text on light surfaces:** Never put `#d1a467` or `#cda76b` text on white or porcelain; use `--color-copper-ink` (`#805d2e`).
5. **No emojis or generic clipart:** Keep UI, decks, and documents crisp and restrained.
6. **No AI cliché copy:** Ban "elevate", "seamless", "unleash", "next-gen", "game-changing", "sparkling magic", or hollow luxury fluff.
7. **No "illustrative" or "example" labels on deliverables:** Never stamp watermarks, captions, or badges with "illustrative" or "example".
8. **No private mobile numbers:** Public phone is always the GBP-aligned landline `020 8870 3925` (`+44 20 8870 3925`). Never publish `07427 925266`.

---

## 9. Related Design Documents

- [DESIGN_SYSTEM.md](docs/design-system/DESIGN_SYSTEM.md) — Full web token reference, Tailwind v4 `@theme` block, contrast matrix, and layout blueprints.
- [BRAND_VOICE_AND_COPY.md](docs/design-system/BRAND_VOICE_AND_COPY.md) — Outcome-led positioning, tone of voice, British English rules, approved contact/legal facts, and copy patterns.
- [BRAND_APPLICATIONS.md](docs/design-system/BRAND_APPLICATIONS.md) — Practical templates and guidelines for applying HQC branding to dashboards, PDFs, pitch decks, emails, social graphics, and print collateral.
