# High Quality Clean — Web Design System Reference

> Technical design system reference for `https://highqualityclean.co.uk` and HQC digital interfaces.  
> For the concise agent-first specification, see root [DESIGN.md](../../DESIGN.md).

---

## 1. Brand Identity Summary

- **Brand Name:** High Quality Clean (Legal: High Quality Clean Ltd)
- **Founded:** 2021, London (`9 Swanage Road, London SW18 2DZ`)
- **Founder:** Pedro Ndombasi, Founder & Managing Director
- **Positioning:** Outcome-led cleaning for London homes, commercial workplaces, managed properties, and complex projects.
- **Core Line:** *Cleaning Defined by the Outcome.*

---

## 2. CSS & Tailwind v4 Tokens

Canonical tokens from `src/styles/global.css`:

```css
@theme {
  --color-ink: #14272c;
  --color-slate: #52656a;
  --color-mist: #f5f2eb;
  --color-porcelain: #f7f5ef;
  --color-gold: #cda76b;
  --color-copper: #d1a467;
  --color-copper-ink: #805d2e; /* Accessible text accent for white and pale surfaces */
  --color-navy: #18363c;
  --color-midnight: #0e2a31;
  --color-night: #091f25;

  --shadow-soft: 0 10px 30px rgb(0 0 0 / 0.1), 0 4px 10px rgb(0 0 0 / 0.06);
  --radius-xl2: 1.25rem;
}
```

### Extended Operational Tokens

Used across `home-motion.css`, `outcome-page.css`, `enquiry-pages.css`, and `utility-pages.css`:

```css
:root {
  --hm-ease: cubic-bezier(0.16, 1, 0.3, 1);
  --hm-ease-soft: cubic-bezier(0.25, 1, 0.5, 1);
  --hm-gutter: 1.25rem; /* 2rem at >= 640px, 3.5rem at >= 1024px */
  --hm-edge: max(var(--hm-gutter), calc((100vw - 1440px) / 2 + var(--hm-gutter)));

  --surface-dark-card: #16363e;
  --rule-light: rgb(14 42 49 / 0.10);
  --rule-light-strong: rgb(14 42 49 / 0.12);
  --rule-dark: rgb(255 255 255 / 0.12);
  --rule-copper: rgb(209 164 103 / 0.35);
  --scrim-midnight: rgb(14 42 49 / 0.80);
}
```

---

## 3. Accessibility & Contrast Matrix

Every foreground/background combination must meet WCAG 2.1 AA (`>= 4.5:1` for normal text, `>= 3:1` for large text and UI components).

| Foreground | Background | Approved Use |
| :--- | :--- | :--- |
| `--color-midnight` (`#0e2a31`) | `#ffffff` or `--color-porcelain` (`#f7f5ef`) | Primary headings, form labels, high-emphasis links |
| `--color-ink` (`#14272c`) | `#ffffff` or `--color-porcelain` (`#f7f5ef`) | Body copy |
| `--color-slate` (`#52656a`) | `#ffffff` or `--color-porcelain` (`#f7f5ef`) | Secondary copy, metadata, captions |
| `--color-copper-ink` (`#805d2e`) | `#ffffff` or `--color-porcelain` (`#f7f5ef`) | Eyebrow kickers, clause numbers, list markers, active accents |
| `#ffffff` | `--color-midnight` (`#0e2a31`), `--color-night` (`#091f25`), `#16363e` | Headings, navigation, dark-band body copy |
| `rgb(255 255 255 / 0.80)` | `--color-midnight` (`#0e2a31`) | Secondary paragraphs on dark grounds |
| `--color-copper` (`#d1a467`) | `--color-midnight` (`#0e2a31`) or `--color-night` (`#091f25`) | Dark-ground kickers, italic hero emphasis, stars, borders |
| `--color-midnight` (`#0e2a31`) | `--color-copper` (`#d1a467`) | Primary CTA button text |

**Prohibited pairing:** Never place `--color-copper` (`#d1a467`) or `--color-gold` (`#cda76b`) text directly on `#ffffff`, `#f7f5ef`, or `#f5f2eb`.

---

## 4. Typography Loading & Hierarchy

Google Fonts import used in `src/layouts/Layout.astro`:

```html
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link
  href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@500;600&family=Manrope:wght@400;500;600;700&display=swap"
  rel="stylesheet"
/>
```

### Core Utility Classes

- `.font-serif`: `"Cormorant Garamond", serif`
- `.section-kicker` / `.meta-label`: `text-xs font-bold uppercase tracking-[0.22em] text-copper-ink` (switch to `text-copper` on dark bands)
- `.section-title`: `mt-4 max-w-4xl font-serif text-4xl font-medium leading-[1.02] tracking-[-0.025em] text-midnight md:text-6xl`
- `.hm-kicker-line`: Prefixes an eyebrow with a `2.5rem × 1px` hairline rule in `currentColor` (hidden on small mobile screens to prevent awkward wrapping).

---

## 5. Layout Blueprints

### Fixed Header (`Header.astro`)
- Height: `5rem` (`h-20`), `bg-midnight/95 backdrop-blur-xl`, bottom border `border-white/10`.
- Left: `hqc-logo-header-3d.svg` (switches to `hqc-monogram-3d.webp` at tight `lg` width).
- Right: 3 service dropdowns (`Property & Facilities`, `Workplaces`, `Homes`), 3 direct links (`How It Works`, `Proof`, `Contact`), and a rounded-full Copper CTA (`Request a Quote`).
- Dropdown menus: `bg-navy`, `border-gold/30`, `rounded-b-xl`, keyboard accessible (`Escape` closes and returns focus).

### Split Hero (`index.astro`, `OutcomePage.astro`, `enquiry-pages.css`)
- Ground: `--color-midnight`, white text.
- Desktop grid: `minmax(0, 52fr) minmax(0, 48fr)` with full-bleed photograph filling the right column and left copy aligned to `--hm-edge`.
- Mobile: Photograph sits on top (`order: -1`) at `2.5 / 1` or `16 / 10` aspect ratio; copy stacks cleanly below.
- Includes eyebrow kicker, H1 with optional Copper italic phrase, concise value paragraph, primary + ghost CTAs, and trust row (`4.9 on Google from 92 reviews · London-based · Outcome-led · Founder-led`).

### Alternating Content Chapters
1. **Fact Bar (`.op-facts`):** Crisp white horizontal strip divided by `1px` vertical light hairlines (`1fr 1.6fr 1fr`).
2. **Route Cards (`.hm-routes`):** 3-column grid on White/Porcelain with `4:3` photography, numbered `01 / 02 / 03` serif index, title, summary, and circular arrow CTA link.
3. **Full-Bleed Stage (`.op-l-stage`):** Full-width architectural photograph with a solid white editorial panel floating over one side—no text directly over busy images.
4. **Dark Proof / Process Band (`.op-ground-midnight`):** `--color-midnight` background framed top and bottom by `1px solid rgb(209 164 103 / 0.35)` copper hairlines.
5. **Footer (`Footer.astro`):** `--color-night` (`#091f25`), top brand band with `hqc-logo-stacked-flat-gold.svg` + `"Cleaning Defined by the Outcome"` + Copper CTA, 4-column link/contact grid, legal copyright bar.

---

## 6. Interactive States & Accessibility Standards

- **Minimum tap target:** `44px × 44px` (`min-h-11` / `min-h-13`) on all interactive controls.
- **Keyboard navigation:** All menus, accordions (`<details>`/`<summary>`), route tabs (`aria-selected`), and modals must support keyboard focus and `Escape` dismissal.
- **Focus visibility:** Global `:focus-visible` outline (`3px solid var(--color-midnight)` + white outer ring) ensures visibility on both light and dark surfaces.
- **Form integrity:** Clear visible `<label>` above every input, explicit disabled states (`bg-porcelain`), accessible error states, and zero reliance on colour alone.
