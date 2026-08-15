# HQC Batch 1 SEO and Technical Review

Review date: 15 August 2026
Source reviewed: `docs/HQC_Website_Copywriting_Batch_1_Pedro_Approved_Draft.txt`
Scope: SEO and technical implementation review only. Pedro's approved commercial positioning and client-facing wording remain unchanged except for the three explicitly shortened meta descriptions below.

## Decision summary

| Page | Required status | Implementation decision |
|---|---|---|
| Homepage | **Approved with technical/SEO amendment** | Keep the approved copy and page intent. Implement the approved title, meta description, H1 and full section hierarchy; expand the selector from three broad choices to the approved outcome choices; keep booking/provider hand-offs controlled until verified. |
| Property & Facilities Cleaning | **Approved with technical/SEO amendment** | Keep the approved copy and keyword ownership. Shorten the meta description, implement the page as the cluster hub rather than the current generic outcome template, and retain the existing property/commercial query parameters. |
| Office Cleaning | **Approved with technical/SEO amendment** | Keep the approved copy and keyword ownership. Shorten the meta description, preserve the distinction from the commercial-cleaning hub, and retain the office-specific quotation and assessment parameters. |
| Home Cleaning | **Approved with technical/SEO amendment** | Keep the approved copy and keyword ownership. Shorten the meta description, provide a home-context selector, and keep Essential Clean as a suitability journey until a booking provider hand-off has been verified. |

None of the four pages needs the agreed commercial proposition reopened. The amendments are implementation controls, metadata trims and route/schema safeguards.

## Cross-page implementation requirements

### 1. Separate SEO title, H1 and display title

The current outcome-page model has one `title` value. It is used as the H1 and is also converted to `${page.title} | High Quality Clean`. That cannot accurately implement Pedro's approved SEO titles and different H1s. Add distinct `seoTitle` and `h1` fields, or equivalent page-specific props. Pass the complete approved SEO title to `Layout` once only, without appending a second brand suffix.

The homepage is already a dedicated page, but its live source currently uses `Cleaning Services London | High Quality Clean` and a different H1. Replace those with Pedro's approved values when the copy is implemented.

### 2. Preserve semantic heading ownership

Each page must have one H1. Use the approved section titles as H2s and the named services, benefits or numbered steps beneath them as H3s. Eyebrows, trust lines, CTA labels and visual captions must remain paragraphs or labels, not extra headings. Do not skip from H1 to H3 in card grids.

The current generic `OutcomePage` renders repeated headings such as “A service shaped around what has to be ready” for every service page. Batch 1 needs page-specific sections and cannot be reduced to the current shared fields without losing approved content and search intent. Extend the data/template schema or create page-specific structured content while retaining shared visual components.

### 3. Preserve keyword ownership

| Search intent | Owning page | Boundary |
|---|---|---|
| cleaning services London | `/` | Broad mixed-buyer discovery. Do not make location or service pages compete for this exact broad intent. |
| property management cleaning London | `/property-facilities-cleaning-london/` | Cluster hub for property professionals. Child pages own communal, agency, void and portfolio-specific terms. |
| commercial cleaning London | `/commercial-cleaning-london/` | Broad workplace/commercial hub. |
| office cleaning London | `/office-cleaning-london/` | Office-specific recurring programme intent. Do not retarget it to generic commercial cleaning. |
| home cleaning services London | `/home-cleaning-london/` | Residential service-selection hub. Child pages own regular, deep, move-in, tenancy and post-construction intents. |

The copy can mention related services naturally. Avoid duplicating the full service descriptions across the homepage, hubs and child pages. Hubs should summarise and link; child pages should carry detailed eligibility, scope and proof.

### 4. Use only verified internal and conversion routes

The repository already has the four canonical routes and the relevant child routes. Preserve trailing slashes. The existing quote page accepts `route`, `buyer` and `service` query parameters and uses them to preselect the journey. Keep those parameters on CTA links so attribution and service context are not discarded.

Provider controls:

- GHL quotation and assessment routes must continue through `/request-a-quote/` and the existing same-origin form/API boundary. Final GHL pipeline, tags, custom-field persistence, notifications and automation remain provider dependencies and require end-to-end verification.
- Pedro's source names Automaid for eligible Essential Clean booking. The repository contains no verified Automaid or Launch27 destination or client integration. Do not invent a URL, iframe, redirect or provider name in production.
- If Launch27 is intended to replace Automaid, that is a provider decision, not a copy amendment. Confirm the provider, eligibility response, destination, return behaviour, tracking and privacy boundary before enabling direct booking.
- Until that verification is complete, Essential Clean CTAs should lead to the existing suitability route: `/request-a-quote/?route=residential&service=essential-clean&buyer=home`.
- Founder video, named reviews, client logos and case studies remain hidden placeholders until the assets and permissions exist. Do not emit `VideoObject`, `Review` or `AggregateRating` schema for placeholders.

### 5. Schema and shared metadata controls

- Keep the existing canonical URL, `WebSite`, business entity and breadcrumb graph.
- Give Property & Facilities, Office and Home a page-specific `Service` node with the approved page description, canonical URL, London `areaServed` and the existing HQC provider reference. Home may remain a `CollectionPage` plus `Service` because it is a service-selection hub.
- The homepage may use an `ItemList` only if its visible service-family links are implemented. Do not represent unverified offers, reviews, bookings or prices in schema.
- The shared layout currently assigns each page's meta description to the organisation and website schema descriptions. Use a stable organisation/site description instead; keep the page description on the `WebPage` or `CollectionPage` node.
- Add FAQ schema only where the exact visible questions and answers exist on the same page. Do not duplicate the global FAQ set across these four pages.

### 6. Template and mobile controls

- Test the longest approved H1, Property & Facilities, at 320, 375, 768 and 1024 CSS pixels. It must not be clipped by the fixed header or hero, and its CTA pair must stack cleanly.
- The nine-option homepage selector and six-option home selector need tap targets of at least the existing button standard, visible keyboard focus, `aria-pressed` state and a result region announced with `aria-live`.
- Keep the selector functional without relying on hover. Preserve query parameters after selection.
- Avoid fixed-height copy containers. The approved sections are materially longer than the current generic template and must expand with text zoom and translation.
- Keep anchor targets offset below the 80-pixel sticky header. The existing `scroll-mt-20` pattern is suitable.
- Use the proof and founder-video spaces only when their controlled assets are available. Do not leave visible “placeholder” copy on the public page.

## Page 1: Homepage

**Status: Approved with technical/SEO amendment**

### Approved search presentation

- URL: `/`
- Primary keyword: `cleaning services London`
- SEO title: `Professional Cleaning Services London | High Quality Clean` (58 characters)
- Meta description: approved as supplied (156 characters)
- H1: `The Right Cleaning Service for the Result You Need`

The keyword does not need to be forced into the H1 because it is already explicit in the title, meta description, opening paragraph and service sections. Preserve the outcome-led H1.

### Heading structure

- H2: Tell Us the Result You Need
  - H3: Property & Facilities
  - H3: Workplaces
  - H3: Homes
- H2: What Do You Need Help With?
- H2: Cleaning Defined by the Outcome
- H2: Cleaning Services for London Homes
  - H3 for each named home service
- H2: One Cleaning Partner Across Properties, Projects and Portfolios
- H2: Cleaning Programmes Built Around the Workplace
- H2: When Routine Cleaning Is Not Enough
- H2: Why Clients Choose HQC When the Result Matters
- H2: Chosen by More Than 300 Clients
- H2: Pedro's Vision for High Quality Clean
- H2: Not Sure Which Cleaning Service You Need?

### Routes and implementation amendments

- `Find My Service` -> `/#find-my-service`
- `Request a Cleaning Quote` -> `/request-a-quote/`
- Property & Facilities -> `/property-facilities-cleaning-london/`
- Workplaces -> `/commercial-cleaning-london/`
- Homes -> `/home-cleaning-london/`
- Pricing -> `/cleaning-prices-london/`
- Office proposal -> `/request-a-quote/?route=commercial&service=office`
- Site visit -> `/request-a-quote/?route=complex&service=office`
- Complex assessment -> `/request-a-quote/?route=complex`
- Why HQC -> `/why-choose-hqc/`
- Success stories -> `/reviews-case-studies/`
- About -> `/about-high-quality-clean/`

The current selector has three broad choices. Pedro's approved selector has nine outcome choices. Implement the nine visible choices and map them to the existing canonical child pages or parameterised quote routes. Essential Clean remains suitability-first. Do not make the selector claim that a direct booking exists before the booking-provider dependency is verified.

The “more than 300 clients” statement may remain visible because it is Pedro-approved, but it must not be converted to rating/review schema. Named proof and logos stay unpublished until verified and permissioned.

## Page 2: Property & Facilities Cleaning

**Status: Approved with technical/SEO amendment**

### Approved search presentation

- URL: `/property-facilities-cleaning-london/`
- Primary keyword: `property management cleaning London`
- SEO title: `Property Management Cleaning London | HQC` (41 characters)
- H1: `Cleaning Support for London Property Managers, Agents and Facilities Teams`
- Meta description amendment: `Cleaning support for London property managers, agents, developers and portfolio teams, covering turnovers, communal areas, post-works cleaning and repeat needs.` (160 characters)

The meta trim removes repetition only; it does not change positioning.

### Heading structure

- H2: One Partner Across the Property Lifecycle
- H2: Cleaning Defined by the Property Outcome
  - H3 for each outcome: occupation, handover, construction residue, shared spaces, repeat requirements and complex work
- H2: Property Services
  - H3 for Estate & Lettings, Move-In & Void, End of Tenancy, Post-Construction, Communal Areas and Portfolio Support
- H2: A Clearer Way to Mobilise Recurring Property Cleaning
- H2: When the Requirement Is More Complex
- H2: Why Property Teams Use HQC
- H2: Tell Us About the Property or Portfolio

### Routes and implementation amendments

- Primary CTA -> `/request-a-quote/?route=commercial&buyer=property`
- Secondary CTA -> `/request-a-quote/?route=complex&buyer=property`
- Estate & Lettings -> `/estate-letting-agent-cleaning-london/`
- Move-In & Void -> `/move-in-void-property-cleaning-london/`
- End of Tenancy -> `/end-of-tenancy-cleaning-london/`
- Post-Construction -> `/post-construction-cleaning-london/`
- Communal Areas -> `/communal-area-cleaning-london/`
- Portfolio Support -> `/portfolio-cleaning-support-london/`

The page owns the property-management cluster overview. Keep child-page excerpts concise so it does not cannibalise the specific service pages. The Site Service Profile graphic must remain a simplified visual, not an exposed internal form. Property proof remains withheld until permission is confirmed.

## Page 3: Office Cleaning

**Status: Approved with technical/SEO amendment**

### Approved search presentation

- URL: `/office-cleaning-london/`
- Primary keyword: `office cleaning London`
- SEO title: `Office Cleaning London | Workplace Cleaning Programmes | HQC` (60 characters)
- H1: `Office Cleaning Programmes Built Around Your Workplace`
- Meta description amendment: `Professional office cleaning in London, built around your workplace, operating hours and agreed service profile. Request an HQC site review.` (140 characters)

The title is at the practical upper boundary but front-loads the exact query and preserves the approved programme positioning. Do not append another brand suffix.

### Heading structure

- H2: Cleaning That Fits the Way Your Workplace Operates
- H2: What an HQC Office Cleaning Programme Can Cover
- H2: From Site Review to Mobilisation
  - H3 for the five numbered stages
- H2: Not Every Task Needs the Same Frequency
- H2: Commercial Deep Cleaning When Routine Maintenance Is Not Enough
- H2: Clear Scope. Labour-Based Quotations. Careful Delivery.
- H2: Who We Work With
- H2: Changing Cleaning Provider?
- H2: Tell Us About Your Workplace

### Routes and implementation amendments

- Primary CTA -> `/request-a-quote/?route=commercial&service=office`
- Secondary CTA -> `/request-a-quote/?route=complex&service=office`
- Commercial deep cleaning -> `/commercial-deep-cleaning-london/`
- Pricing -> `/cleaning-prices-london/`

This page owns `office cleaning London`. Keep `/commercial-cleaning-london/` as the broader commercial hub and link the two pages reciprocally. The quote form already exposes office service selection, frequency, operating hours, current-provider/TUPE context and mobilisation requirements for the commercial route. Upload handling remains a controlled follow-up route, not a public file upload, until storage, access and retention are approved.

## Page 4: Home Cleaning

**Status: Approved with technical/SEO amendment**

### Approved search presentation

- URL: `/home-cleaning-london/`
- Primary keyword: `home cleaning services London`
- SEO title: `Home Cleaning Services London | High Quality Clean` (50 characters)
- H1: `Home Cleaning Starts with the Result You Need`
- Meta description amendment: `Professional home cleaning in London for regular maintenance, deep cleaning, move-ins, tenancy handovers and post-construction needs.` (133 characters)

### Heading structure

- H2: Which Home Cleaning Service Is Right for You?
  - H3 for Essential Clean, Deep Clean, Move-In Reset, End of Tenancy, Post-Construction and Complex Property Cleaning
- H2: Essential Clean: Maintain and Improve
- H2: When Essential Clean Is Not the Right Service
- H2: We Do Not Price Bedrooms Alone
- H2: Not Sure What You Need?
- H2: Cleaning with Clear Boundaries
- H2: Chosen by More Than 300 Clients
- H2: Find the Right Cleaning Route for Your Home

### Routes and implementation amendments

- Primary selector CTA -> a home-context selector on `/home-cleaning-london/`, or `/#find-my-service` only if the homepage selector can retain home context
- Secondary CTA -> `/request-a-quote/?route=residential`
- Essential Clean suitability -> `/request-a-quote/?route=residential&service=essential-clean&buyer=home`
- Deep Clean -> `/request-a-quote/?route=residential&service=deep-clean`
- Move-In Reset -> `/request-a-quote/?route=residential&service=move-in`
- End of Tenancy -> `/request-a-quote/?route=residential&service=end-of-tenancy`
- Post-Construction -> `/request-a-quote/?route=complex&service=post-construction`
- Complex Property -> `/request-a-quote/?route=complex&service=complex-property`
- Pricing -> `/cleaning-prices-london/`

The current home-page primary CTA returns visitors to the homepage's general selector. Prefer a page-local home selector so the visitor does not lose context. Keep the hub concise around selection and boundaries; the child pages own detailed service scope. The Chelsea/Fulham proof and “clients abroad” evidence remain unpublished unless source evidence and permission are confirmed.

## Evidence from the current repository

- `src/pages/index.astro`: dedicated homepage, current title/H1, three buyer routes and shared selector.
- `src/data/outcome-pages.ts`: canonical slugs, keyword ownership, CTA labels and parameterised quote routes for the three service hubs and their child pages.
- `src/pages/[slug].astro`: current coupling of display title, H1 and generated SEO title; current page type and `Service` schema generation.
- `src/components/OutcomePage.astro`: generic repeated section template, hero and mobile CTA behaviour.
- `src/components/ServiceSelector.astro`: current three-choice selector, accessible pressed state, live result region and existing route mappings.
- `src/pages/request-a-quote.astro`: supported residential, commercial and complex routes; service aliases; campaign context; commercial frequency, TUPE, operating-hours and mobilisation fields; secure-follow-up note for files.
- `src/layouts/Layout.astro`: canonical generation, global schema graph and the current page-description leakage into organisation/site descriptions.
- `src/middleware.ts`: canonical redirects from legacy office, residential and quote routes.

## Release acceptance checks

Before publication, verify all four pages against the source document and confirm:

1. Exact approved H1 and client-facing copy are present, with only the three recorded meta trims.
2. SEO titles render once, canonicals are self-referencing, and each page returns 200 at its approved URL.
3. Heading order is valid and all internal links resolve without redirect chains.
4. Selector and CTA query parameters survive navigation and populate the intended quote route.
5. A labelled test submission for each relevant GHL route proves field persistence, workflow execution and actual destination. A success message or HTTP 200 alone is insufficient.
6. No direct booking link is exposed until the Automaid/Launch27 dependency and eligibility hand-off are verified.
7. Schema validates and contains no placeholder reviews, ratings, prices, video or unverified claims.
8. Desktop and mobile visual QA covers 320, 375, 768, 1024 and a wide desktop viewport, including 200% text zoom and keyboard-only selector use.
9. Proof, logos and founder video are either permissioned final assets or absent from the public output.

## Local implementation outcome

All four pages are implemented from the canonical extracted source through a dedicated Batch 1 data and rendering layer. Their approved SEO titles, amended meta descriptions, H1s, canonical paths, CTA destinations, internal links and page-specific schema are covered by `npm run test:batch-one`. Existing same-origin form and webhook routing is covered separately by `npm run test:forms`.

The local implementation status for Homepage, Property & Facilities Cleaning, Office Cleaning and Home Cleaning remains **Approved with technical/SEO amendment**. The amendments are limited to the SEO trims and technical controls recorded above. No provider hand-off, direct-booking destination, GHL mutation, deployment or client communication is included in this implementation.

Still required before publication: mobile and desktop visual QA, provider-confirmed Essential Clean booking ownership, and labelled end-to-end submissions proving GHL field persistence and workflow execution. These are release gates, not evidence against the local page implementation.
