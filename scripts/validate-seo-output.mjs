import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve('dist');
const site = 'https://hynovaenterprises.com';
const routes = [
  '/',
  '/solutions/',
  '/how-it-works/',
  '/about/',
  '/our-story/',
  '/contact/',
  '/join/',
  '/resources/',
  '/apartment-security-system-maintenance-nairobi/',
  '/resources/apartment-cctv-maintenance-kenya/',
  '/resources/apartment-security-maintenance-plan/',
  '/resources/automatic-gate-intercom-maintenance/',
  '/resources/property-security-systems-coordination/',
];
const articleRoutes = routes.filter((route) => route.startsWith('/resources/') && route !== '/resources/');
const errors = [];
const htmlByRoute = new Map();

function outputFile(route) {
  return path.join(root, route === '/' ? 'index.html' : route.slice(1), ...(route === '/' ? [] : ['index.html']));
}

function routeFromHref(href, sourceRoute) {
  if (!href || href.startsWith('#') || /^(mailto:|tel:|sms:|javascript:|data:)/i.test(href)) return null;

  // Resolve relative URLs against the page containing the link, not the site root.
  let url;
  try { url = new URL(href, site + sourceRoute); } catch { return null; }
  if (url.origin !== site) return null;

  // Static files are assets, never generated HTML routes.
  const pathname = decodeURIComponent(url.pathname);
  if (pathname.startsWith('/assets/')) return null;
  if (/\.(?:css|js|mjs|map|svg|png|jpg|jpeg|webp|avif|gif|ico|woff|woff2|ttf|eot|pdf|json|txt|xml)$/i.test(pathname)) return null;

  return pathname.endsWith('/') ? pathname : pathname + '/';
}

for (const route of routes) {
  const file = outputFile(route);
  if (!fs.existsSync(file)) {
    errors.push('Missing prerendered route: ' + route);
    continue;
  }
  const html = fs.readFileSync(file, 'utf8');
  htmlByRoute.set(route, html);
  const fallbackPosition = html.indexOf('<main id="seo-prerendered"');
  const rootPosition = html.indexOf('<div id="root"></div>');
  if (fallbackPosition < 0 || rootPosition < 0 || fallbackPosition > rootPosition) {
    errors.push('Prerendered fallback must be present outside and before the empty React root: ' + route);
  }
  const canonical = site + route;
  if (!html.includes('rel="canonical" href="' + canonical + '"')) errors.push('Missing or incorrect canonical: ' + route);
  if (!/<h1(?:\s|>)/i.test(html)) errors.push('Missing H1: ' + route);
  if (!/<meta\s+name="description"\s+content="[^"]{30,}"/i.test(html)) errors.push('Missing or too-short meta description: ' + route);
  if (!html.includes('application/ld+json')) errors.push('Missing structured data: ' + route);
}

const aboutHtml = htmlByRoute.get('/about/');
if (aboutHtml && !aboutHtml.includes('/our-story/')) errors.push('About page prerendered content is missing the Learn More About HYNOVA link.');
const storyHtml = htmlByRoute.get('/our-story/');
if (storyHtml) {
  for (const required of ['Your property. Our responsibility. Your peace of mind.', 'Confidence across distance', 'vetted specialist contractors', 'Request a quotation', '/solutions/', '/apartment-security-system-maintenance-nairobi/']) {
    if (!storyHtml.includes(required)) errors.push('Our Story page is missing required brand content or conversion link: ' + required);
  }
}

for (const route of articleRoutes) {
  const html = htmlByRoute.get(route);
  if (!html) continue;
  for (const required of ['Frequently asked questions', 'Assess My Property', 'Related guides', '/apartment-security-system-maintenance-nairobi/#assess-property']) {
    if (!html.includes(required)) errors.push('Missing "' + required + '" in ' + route);
  }
  if (!html.includes('"@type":"FAQPage"')) errors.push('Missing FAQPage structured data: ' + route);
  const sectionCount = (html.match(/<section(?:\s|>)/g) || []).length;
  if (sectionCount < 8) errors.push('Article appears incomplete in prerendered HTML (' + sectionCount + ' sections): ' + route);
}

// Every same-site link in the prerendered output must resolve to one of the
// generated routes. This catches broken links before Cloudflare publishes them.
for (const [sourceRoute, html] of htmlByRoute) {
  for (const match of html.matchAll(/\bhref="([^"]+)"/g)) {
    const target = routeFromHref(match[1], sourceRoute);
    if (!target) continue;
    if (!routes.includes(target)) {
      errors.push('Internal link from ' + sourceRoute + ' points to an ungenerated route: ' + match[1]);
    }
  }
}

const sitemapPath = path.join(root, 'sitemap.xml');
const sitemap = fs.existsSync(sitemapPath) ? fs.readFileSync(sitemapPath, 'utf8') : '';
if (!sitemap) errors.push('Missing sitemap.xml');
const sitemapUrls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
const expectedUrls = routes.map((route) => site + route);
for (const url of expectedUrls) if (!sitemapUrls.includes(url)) errors.push('Missing sitemap URL: ' + url);
for (const url of sitemapUrls) if (!expectedUrls.includes(url)) errors.push('Unexpected sitemap URL: ' + url);
if (sitemapUrls.length !== expectedUrls.length) errors.push('Sitemap URL count mismatch: expected ' + expectedUrls.length + ', found ' + sitemapUrls.length);

const robotsPath = path.join(root, 'robots.txt');
const robots = fs.existsSync(robotsPath) ? fs.readFileSync(robotsPath, 'utf8') : '';
if (!robots.includes('Sitemap: ' + site + '/sitemap.xml')) errors.push('robots.txt does not reference sitemap.xml');

if (errors.length) {
  console.error('SEO validation failed:\n- ' + errors.join('\n- '));
  process.exit(1);
}
console.log('SEO validation passed for all ' + routes.length + ' routes, article content, FAQs, assessment CTAs, related/internal links, canonicals, sitemap and robots.txt.');
