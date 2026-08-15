import approvedSource from '../../docs/HQC_Website_Copywriting_Batch_1_Pedro_Approved_Draft.txt?raw';

export type BatchOnePage = {
  slug: string;
  path: string;
  marker: string;
  nextMarker: string;
  primaryKeyword: string;
  seoTitle: string;
  metaDescription: string;
  h1: string;
  primaryCta: string;
  primaryHref: string;
  secondaryCta: string;
  secondaryHref: string;
  eyebrow: string;
  heroImage: string;
  sectionHeadings: string[];
  h3Headings: string[];
  selectorChoices?: Record<string, { href: string; cta: string }>;
  ctaRouteOverrides?: Record<string, string>;
  controlledProofLines?: string[];
};

const quote = '/request-a-quote/';

export const batchOnePages: BatchOnePage[] = [
  {
    slug: 'home',
    path: '/',
    marker: 'PAGE 1 - HOMEPAGE',
    nextMarker: 'PAGE 2 - PROPERTY & FACILITIES CLEANING',
    primaryKeyword: 'cleaning services London',
    seoTitle: 'Professional Cleaning Services London | High Quality Clean',
    metaDescription: 'Professional cleaning services for London homes, workplaces and managed properties. Find the right HQC service for the condition, outcome and work required.',
    h1: 'The Right Cleaning Service for the Result You Need',
    primaryCta: 'Find My Service',
    primaryHref: '#find-my-service',
    secondaryCta: 'Request a Cleaning Quote',
    secondaryHref: quote,
    eyebrow: 'Cleaning Defined by the Outcome',
    heroImage: '/images/luxury-home/hyde-park-apartment.webp',
    sectionHeadings: [
      'Tell Us the Result You Need',
      'Property & Facilities',
      'Workplaces',
      'Homes',
      'What Do You Need Help With?',
      'Cleaning Defined by the Outcome',
      'Cleaning Services for London Homes',
      'Essential Clean™ - Maintain and improve',
      'Deep Clean™ - Restore',
      'Move-In Reset™ - Prepare for occupation',
      'End of Tenancy™ - Prepare for handover',
      'Post-Construction™ - Remove works residue',
      'One Cleaning Partner Across Properties, Projects and Portfolios',
      'Cleaning Programmes Built Around the Workplace',
      'When Routine Cleaning Is Not Enough',
      'Why Clients Choose HQC When the Result Matters',
      'Chosen by More Than 300 Clients',
      'Pedro’s Vision for High Quality Clean',
      'Not Sure Which Cleaning Service You Need?'
    ],
    h3Headings: [
      'Property & Facilities',
      'Workplaces',
      'Homes',
      'Essential Clean™ - Maintain and improve',
      'Deep Clean™ - Restore',
      'Move-In Reset™ - Prepare for occupation',
      'End of Tenancy™ - Prepare for handover',
      'Post-Construction™ - Remove works residue'
    ],
    selectorChoices: {
      'Keep my home consistently clean': { href: `${quote}?route=residential&service=essential-clean&buyer=home`, cta: 'Check Essential Clean™ Suitability' },
      'Restore a home that needs more attention': { href: `${quote}?route=residential&service=deep-clean`, cta: 'Request a Deep-Clean Quote' },
      'Prepare a property before moving in': { href: `${quote}?route=residential&service=move-in`, cta: 'Request a Move-In Reset™ Quote' },
      'Prepare a property for handover': { href: `${quote}?route=residential&service=end-of-tenancy`, cta: 'Request an End of Tenancy Quote' },
      'Remove dust and residue after building work': { href: `${quote}?route=complex&service=post-construction`, cta: 'Request a Post-Construction Assessment' },
      'Arrange cleaning for a workplace': { href: '/office-cleaning-london/', cta: 'Explore Workplace Cleaning' },
      'Arrange cleaning across properties or a portfolio': { href: '/property-facilities-cleaning-london/', cta: 'Explore Property & Facilities Cleaning' },
      'Discuss a large or complex property': { href: `${quote}?route=complex&service=complex-property`, cta: 'Request a Complex Service Assessment' },
      'I am not sure': { href: quote, cta: 'Request a Quote' }
    }
  },
  {
    slug: 'property-facilities-cleaning-london',
    path: '/property-facilities-cleaning-london/',
    marker: 'PAGE 2 - PROPERTY & FACILITIES CLEANING',
    nextMarker: 'PAGE 3 - OFFICE CLEANING',
    primaryKeyword: 'property management cleaning London',
    seoTitle: 'Property Management Cleaning London | HQC',
    metaDescription: 'Cleaning support for London property managers, agents, developers and portfolio teams, covering turnovers, communal areas, post-works cleaning and repeat needs.',
    h1: 'Cleaning Support for London Property Managers, Agents and Facilities Teams',
    primaryCta: 'Discuss Your Property Requirements',
    primaryHref: `${quote}?route=commercial&buyer=property`,
    secondaryCta: 'Request a Site or Portfolio Assessment',
    secondaryHref: `${quote}?route=complex&buyer=property`,
    eyebrow: 'Property & Facilities',
    heroImage: '/images/instock/london-property-living-room.webp',
    sectionHeadings: [
      'One Partner Across the Property Lifecycle',
      'Cleaning Defined by the Property Outcome',
      'Prepare for occupation',
      'Prepare for handover',
      'Remove construction residue',
      'Maintain shared spaces',
      'Coordinate repeated requirements',
      'Manage unusual or complex work',
      'Property Services',
      'Estate & Lettings Agent Cleaning',
      'Move-In & Void Property Cleaning',
      'End of Tenancy™',
      'Post-Construction™',
      'Communal Area Cleaning',
      'Portfolio Cleaning Support',
      'A Clearer Way to Mobilise Recurring Property Cleaning',
      'When the Requirement Is More Complex',
      'Why Property Teams Use HQC',
      'Tell Us About the Property or Portfolio'
    ],
    h3Headings: [
      'Prepare for occupation',
      'Prepare for handover',
      'Remove construction residue',
      'Maintain shared spaces',
      'Coordinate repeated requirements',
      'Manage unusual or complex work',
      'Estate & Lettings Agent Cleaning',
      'Move-In & Void Property Cleaning',
      'End of Tenancy™',
      'Post-Construction™',
      'Communal Area Cleaning',
      'Portfolio Cleaning Support'
    ]
  },
  {
    slug: 'office-cleaning-london',
    path: '/office-cleaning-london/',
    marker: 'PAGE 3 - OFFICE CLEANING',
    nextMarker: 'PAGE 4 - HOME CLEANING',
    primaryKeyword: 'office cleaning London',
    seoTitle: 'Office Cleaning London | Workplace Cleaning Programmes | HQC',
    metaDescription: 'Professional office cleaning in London, built around your workplace, operating hours and agreed service profile. Request an HQC site review.',
    h1: 'Office Cleaning Programmes Built Around Your Workplace',
    primaryCta: 'Request an Office Cleaning Proposal',
    primaryHref: `${quote}?route=commercial&service=office`,
    secondaryCta: 'Arrange a Site Visit',
    secondaryHref: `${quote}?route=complex&service=office`,
    eyebrow: 'Workplaces',
    heroImage: '/images/services/office-cleaning/office-cleaning-1.webp',
    sectionHeadings: [
      'Cleaning That Fits the Way Your Workplace Operates',
      'What an HQC Office Cleaning Programme Can Cover',
      'From Site Review to Mobilisation',
      '1. Understand the workplace',
      '2. Define the service profile',
      '3. Plan delivery',
      '4. Mobilise',
      '5. Review performance',
      'Not Every Task Needs the Same Frequency',
      'Commercial Deep Cleaning When Routine Maintenance Is Not Enough',
      'Clear Scope. Labour-Based Quotations. Careful Delivery.',
      'Who We Work With',
      'Changing Cleaning Provider?',
      'Tell Us About Your Workplace'
    ],
    h3Headings: [
      '1. Understand the workplace',
      '2. Define the service profile',
      '3. Plan delivery',
      '4. Mobilise',
      '5. Review performance'
    ]
  },
  {
    slug: 'home-cleaning-london',
    path: '/home-cleaning-london/',
    marker: 'PAGE 4 - HOME CLEANING',
    nextMarker: 'Shared Design Notes for Batch 1',
    primaryKeyword: 'home cleaning services London',
    seoTitle: 'Home Cleaning Services London | High Quality Clean',
    metaDescription: 'Professional home cleaning in London for regular maintenance, deep cleaning, move-ins, tenancy handovers and post-construction needs.',
    h1: 'Home Cleaning Starts with the Result You Need',
    primaryCta: 'Find My Home Cleaning Service',
    primaryHref: '#home-service-selector',
    secondaryCta: 'Request a Quote',
    secondaryHref: `${quote}?route=residential`,
    eyebrow: 'Homes & Private Clients',
    heroImage: '/images/luxury-home/richmond-living-room.webp',
    sectionHeadings: [
      'Which Home Cleaning Service Is Right for You?',
      'I want to keep my home consistently clean - Essential Clean™',
      'My home needs more attention than a regular clean - Deep Clean™',
      'I am moving into a property - Move-In Reset™',
      'I am moving out - End of Tenancy™',
      'Builders or decorators have finished - Post-Construction™',
      'The property is large, unusual or complex - Complex Property Cleaning',
      'Essential Clean™: Maintain and Improve',
      'When Essential Clean™ Is Not the Right Service',
      'We Do Not Price Bedrooms Alone',
      'Not Sure What You Need?',
      'Cleaning with Clear Boundaries',
      'Chosen by More Than 300 Clients',
      'Find the Right Cleaning Route for Your Home'
    ],
    h3Headings: [
      'I want to keep my home consistently clean - Essential Clean™',
      'My home needs more attention than a regular clean - Deep Clean™',
      'I am moving into a property - Move-In Reset™',
      'I am moving out - End of Tenancy™',
      'Builders or decorators have finished - Post-Construction™',
      'The property is large, unusual or complex - Complex Property Cleaning'
    ],
    ctaRouteOverrides: {
      'Find My Service': '#home-service-selector',
      'Request a Complex Service Assessment': `${quote}?route=complex&service=complex-property`
    },
    selectorChoices: {
      'I want to keep my home consistently clean - Essential Clean™': { href: `${quote}?route=residential&service=essential-clean&buyer=home`, cta: 'Check Essential Clean™ Suitability' },
      'My home needs more attention than a regular clean - Deep Clean™': { href: `${quote}?route=residential&service=deep-clean`, cta: 'Request a Deep-Clean Quote' },
      'I am moving into a property - Move-In Reset™': { href: `${quote}?route=residential&service=move-in`, cta: 'Request a Move-In Reset™ Quote' },
      'I am moving out - End of Tenancy™': { href: `${quote}?route=residential&service=end-of-tenancy`, cta: 'Request an End of Tenancy Quote' },
      'Builders or decorators have finished - Post-Construction™': { href: `${quote}?route=complex&service=post-construction`, cta: 'Request a Post-Construction Assessment' },
      'The property is large, unusual or complex - Complex Property Cleaning': { href: `${quote}?route=complex&service=complex-property`, cta: 'Request a Complex Service Assessment' }
    },
    controlledProofLines: [
      'Chosen by More Than 300 Clients',
      'HQC has worked with private clients across London, including clients who live abroad and rely on us to look after their London properties.',
      'PROOF PLACEHOLDER: Chelsea recurring-client story and Fulham referral relationship, subject to final permission confirmation.',
      'Potential proof message: Clients trust HQC to care for London homes even when they are not in the country.',
      'This message should be used only once the supporting client permissions and evidence are confirmed.'
    ]
  }
];

const ctaRoutes: Record<string, string> = {
  'Find My Service': '#find-my-service',
  'Request a Cleaning Quote': quote,
  'Request a Quote': quote,
  'Explore Property & Facilities Cleaning': '/property-facilities-cleaning-london/',
  'Explore Workplace Cleaning': '/commercial-cleaning-london/',
  'Find the Right Home Service': '/home-cleaning-london/',
  'How HQC Pricing Works': '/cleaning-prices-london/',
  'Check Essential Clean™ Suitability': `${quote}?route=residential&service=essential-clean&buyer=home`,
  'Request a Deep-Clean Quote': `${quote}?route=residential&service=deep-clean`,
  'Request a Move-In Reset™ Quote': `${quote}?route=residential&service=move-in`,
  'Request an End of Tenancy Quote': `${quote}?route=residential&service=end-of-tenancy`,
  'Request a Post-Construction Assessment': `${quote}?route=complex&service=post-construction`,
  'Discuss Your Property Requirements': `${quote}?route=commercial&buyer=property`,
  'Request an Office Cleaning Proposal': `${quote}?route=commercial&service=office`,
  'Arrange a Site Visit': `${quote}?route=complex&service=office`,
  'Request a Complex Service Assessment': `${quote}?route=complex`,
  'Why Choose HQC': '/why-choose-hqc/',
  'Read Client Success Stories': '/reviews-case-studies/',
  'About HQC': '/about-high-quality-clean/',
  'Request a Site or Portfolio Assessment': `${quote}?route=complex&buyer=property`,
  'Estate & Lettings Agent Cleaning': '/estate-letting-agent-cleaning-london/',
  'Move-In & Void Property Cleaning': '/move-in-void-property-cleaning-london/',
  'End of Tenancy Cleaning': '/end-of-tenancy-cleaning-london/',
  'Post-Construction Cleaning': '/post-construction-cleaning-london/',
  'Communal Area Cleaning': '/communal-area-cleaning-london/',
  'Portfolio Cleaning Support': '/portfolio-cleaning-support-london/',
  'Request a Site Assessment': `${quote}?route=complex&buyer=property`,
  'Commercial Deep Cleaning': '/commercial-deep-cleaning-london/',
  'Check My Home': `${quote}?route=residential&service=essential-clean&buyer=home`,
  'Find My Home Cleaning Service': '#home-service-selector'
};

const controlledPrefixes = [
  'DESIGN NOTE:',
  'TECHNICAL PLACEHOLDER:',
  'VISUAL PLACEHOLDER:',
  'PROOF PLACEHOLDER:',
  'FOUNDER VIDEO PLACEHOLDER:',
  'FORM ROUTE:'
];

const presentationalPrefixes = [
  'Supporting trust line:',
  'Supporting line:'
];

export type BatchOneBlock =
  | { type: 'heading'; text: string; level: 2 | 3 }
  | { type: 'copy'; text: string }
  | { type: 'choice'; text: string; href: string; cta: string; level?: 3 }
  | { type: 'cta'; label: string; href: string; secondary: boolean };

function pageSource(page: BatchOnePage) {
  const start = approvedSource.indexOf(page.marker);
  const end = approvedSource.indexOf(page.nextMarker, start + page.marker.length);
  if (start < 0 || end < 0) throw new Error(`Approved source markers missing for ${page.path}`);
  return approvedSource.slice(start, end);
}

export function approvedPageBlocks(page: BatchOnePage): BatchOneBlock[] {
  const lines = pageSource(page).split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const h1Index = lines.indexOf(`H1 - ${page.h1}`);
  if (h1Index < 0) throw new Error(`Approved H1 missing for ${page.path}`);

  const blocks = lines.slice(h1Index + 1).flatMap((line): BatchOneBlock[] => {
    if (page.controlledProofLines?.includes(line)) return [];
    if (controlledPrefixes.some((prefix) => line.startsWith(prefix))) return [];
    if (line.startsWith('STATUS:')) return [];
    if (['Hero', 'Start with what you need to achieve', 'Service selector'].includes(line)) return [];

    const presentationalPrefix = presentationalPrefixes.find((prefix) => line.startsWith(prefix));
    if (presentationalPrefix) {
      return [{ type: 'copy', text: line.slice(presentationalPrefix.length).trim() }];
    }

    const heading = line.startsWith('H2 - ') ? line.slice(5) : line;
    const choice = page.selectorChoices?.[line];
    if (choice) {
      return [{
        type: 'choice',
        text: line,
        href: choice.href,
        cta: choice.cta,
        level: page.h3Headings.includes(line) ? 3 : undefined
      }];
    }
    if (page.sectionHeadings.includes(heading)) {
      return [{ type: 'heading', text: heading, level: page.h3Headings.includes(heading) ? 3 : 2 }];
    }

    const ctaMatch = line.match(/^(Primary CTA|Secondary CTA|CTA): (.+)$/);
    if (ctaMatch) {
      const label = ctaMatch[2];
      const href = page.ctaRouteOverrides?.[label] ?? (label === page.primaryCta
        ? page.primaryHref
        : label === page.secondaryCta
          ? page.secondaryHref
          : ctaRoutes[label]);
      if (!href) throw new Error(`No approved internal route for CTA "${label}" on ${page.path}`);
      return [{ type: 'cta', label, href, secondary: ctaMatch[1] === 'Secondary CTA' }];
    }

    return [{ type: 'copy', text: line }];
  });

  if (page.selectorChoices) {
    const expectedChoices = Object.keys(page.selectorChoices).length;
    const renderedChoices = blocks.filter((block) => block.type === 'choice').length;
    if (renderedChoices !== expectedChoices) {
      throw new Error(`Expected ${expectedChoices} selector choices on ${page.path}, found ${renderedChoices}`);
    }
  }

  return blocks;
}

export function getBatchOnePage(slug: string) {
  return batchOnePages.find((page) => page.slug === slug);
}

export { approvedSource };
