import { access, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const read = (path) => readFile(resolve(root, path), 'utf8');
const failures = [];
const expect = (condition, message) => { if (!condition) failures.push(message); };

const data = await read('src/data/batch-one-pages.ts');
const normalizedData = data.replaceAll('${quote}', '/request-a-quote/');
const component = await read('src/components/BatchOnePage.astro');
const document = await read('src/components/BatchOneDocument.astro');
const layout = await read('src/layouts/Layout.astro');
const dynamicPage = await read('src/pages/[slug].astro');
const middleware = await read('src/middleware.ts');
const approvedSource = await read('docs/HQC_Website_Copywriting_Batch_1_Pedro_Approved_Draft.txt');

const pages = [
  ['home', '/', 'Professional Cleaning Services London | High Quality Clean', 'The Right Cleaning Service for the Result You Need', 'Find My Service', '#find-my-service', 'Request a Cleaning Quote', '/request-a-quote/'],
  ['property-facilities-cleaning-london', '/property-facilities-cleaning-london/', 'Property Management Cleaning London | HQC', 'Cleaning Support for London Property Managers, Agents and Facilities Teams', 'Discuss Your Property Requirements', '/request-a-quote/?route=commercial&buyer=property', 'Request a Site or Portfolio Assessment', '/request-a-quote/?route=complex&buyer=property'],
  ['office-cleaning-london', '/office-cleaning-london/', 'Office Cleaning London | Workplace Cleaning Programmes | HQC', 'Office Cleaning Programmes Built Around Your Workplace', 'Request an Office Cleaning Proposal', '/request-a-quote/?route=commercial&service=office', 'Arrange a Site Visit', '/request-a-quote/?route=complex&service=office'],
  ['home-cleaning-london', '/home-cleaning-london/', 'Home Cleaning Services London | High Quality Clean', 'Home Cleaning Starts with the Result You Need', 'Find My Home Cleaning Service', '#home-service-selector', 'Request a Quote', '/request-a-quote/?route=residential']
];

for (const [slug, path, title, h1, primary, primaryHref, secondary, secondaryHref] of pages) {
  for (const value of [slug, path, title, h1, primary, primaryHref, secondary, secondaryHref]) {
    expect(normalizedData.includes(`'${value}'`) || normalizedData.includes(`\`${value}\``), `${slug} data is missing ${value}`);
  }
  const pageFile = slug === 'home' ? 'src/pages/index.astro' : `src/pages/${slug}.astro`;
  const source = await read(pageFile);
  expect(source.includes(`getBatchOnePage('${slug}')`), `${pageFile} must use the approved Batch 1 source`);
}

for (const route of [
  '/estate-letting-agent-cleaning-london/', '/move-in-void-property-cleaning-london/',
  '/end-of-tenancy-cleaning-london/', '/post-construction-cleaning-london/',
  '/communal-area-cleaning-london/', '/portfolio-cleaning-support-london/',
  '/commercial-cleaning-london/', '/commercial-deep-cleaning-london/', '/cleaning-prices-london/',
  '/request-a-quote/?route=residential&service=essential-clean&buyer=home',
  '/request-a-quote/?route=complex&service=complex-property'
]) expect(normalizedData.includes(route), `Approved internal route is missing: ${route}`);

expect(component.includes('<h1') && component.includes('page.h1'), 'Template must render the approved H1');
expect(component.includes("page.slug === 'home'") && component.includes("'find-my-service'"), 'Homepage primary CTA must resolve to its visible selector');
expect(component.includes('block.level === 2') && component.includes('<h2') && component.includes('<h3'), 'Template must preserve H2/H3 hierarchy');
expect(data.includes("'Supporting trust line:'") && data.includes("'Supporting line:'") && data.includes('line.slice(presentationalPrefix.length).trim()'), 'Editorial supporting-line prefixes must be stripped while preserving approved copy');
expect(component.includes('aria-pressed="false"') && component.includes('aria-live="polite"') && component.includes("choice.setAttribute('aria-pressed'"), 'Selectors must expose pressed state and a live result region');
expect((data.match(/selectorChoices:/g) ?? []).length === 2, 'Homepage and Home Cleaning must each define selector choices');
expect(data.includes('Expected ${expectedChoices} selector choices'), 'Selector parser must enforce the configured option count');
for (const proofLine of [
  'Chosen by More Than 300 Clients',
  'HQC has worked with private clients across London, including clients who live abroad and rely on us to look after their London properties.',
  'PROOF PLACEHOLDER: Chelsea recurring-client story and Fulham referral relationship, subject to final permission confirmation.',
  'Potential proof message: Clients trust HQC to care for London homes even when they are not in the country.',
  'This message should be used only once the supporting client permissions and evidence are confirmed.'
]) {
  expect(approvedSource.includes(proofLine), `Canonical proof control line is missing from source: ${proofLine}`);
  expect(data.includes(`'${proofLine}'`), `Home proof control must suppress exact source line: ${proofLine}`);
}
expect(data.includes('page.controlledProofLines?.includes(line)'), 'Parser must suppress controlled proof before rendering');
expect(document.includes("'@type': 'Service'") && document.includes("'@type': 'ItemList'"), 'Batch pages must provide page-specific Service and homepage ItemList schema');
expect(layout.includes('<link rel="canonical" href={canonicalUrl}'), 'Shared layout must emit a self-referencing canonical');
expect(layout.includes('description: siteDescription'), 'Organization and website schema must use stable site copy');
for (const slug of pages.slice(1).map(([slug]) => slug)) {
  expect(dynamicPage.includes(`'${slug}'`), `Dynamic route must exclude dedicated Batch 1 page ${slug}`);
}
for (const image of [
  'public/images/luxury-home/hyde-park-apartment.webp',
  'public/images/instock/london-property-living-room.webp',
  'public/images/services/office-cleaning/office-cleaning-1.webp',
  'public/images/luxury-home/richmond-living-room.webp'
]) {
  try { await access(resolve(root, image)); } catch { failures.push(`Batch 1 hero image is missing: ${image}`); }
}
expect(!data.includes('api.web3forms.com'), 'Batch 1 must not introduce a provider route');
expect(component.includes('href={block.href}'), 'Approved CTA and internal routes must render without rewriting');
expect(
  middleware.includes("incomingUrl.hostname.endsWith('.hqc-london.pages.dev')")
    && middleware.includes("incomingUrl.hostname !== 'hqc-london.pages.dev'")
    && middleware.includes('localRequest || previewRequest ? incomingUrl.origin : CANONICAL_ORIGIN'),
  'Branch and deployment Pages URLs must stay reviewable while the root Pages host remains canonicalized'
);

if (failures.length) {
  console.error(`Batch 1 verification failed (${failures.length}):`);
  failures.forEach((failure) => console.error(`- ${failure}`));
  process.exit(1);
}

console.log('Batch 1 verification passed for 4 page sources, SEO titles, H1s, canonicals, CTA routes, schema, internal links, and dedicated route ownership.');
