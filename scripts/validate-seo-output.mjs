import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve('dist');
const site = 'https://hynovaenterprises.com';
const routes = [
  '/',
  '/resources/',
  '/resources/apartment-cctv-maintenance-kenya/',
  '/resources/apartment-security-maintenance-plan/',
  '/resources/automatic-gate-intercom-maintenance/',
  '/resources/property-security-systems-coordination/',
  '/apartment-security-system-maintenance-nairobi/'
];
const errors = [];
for (const route of routes) {
  const file = path.join(root, route === '/' ? 'index.html' : route.slice(1), ...(route === '/' ? [] : ['index.html']));
  if (!fs.existsSync(file)) { errors.push('Missing prerendered route: ' + route); continue; }
  const html = fs.readFileSync(file, 'utf8');
  const canonical = site + route;
  if (!html.includes('rel="canonical" href="' + canonical + '"')) errors.push('Missing or incorrect canonical: ' + route);
  if (!html.includes('<h1>')) errors.push('Missing H1: ' + route);
  if (!html.includes('name="description"')) errors.push('Missing meta description: ' + route);
}
for (const route of routes.slice(2, 6)) {
  const file = path.join(root, route.slice(1), 'index.html');
  if (!fs.existsSync(file)) continue;
  const html = fs.readFileSync(file, 'utf8');
  for (const required of ['Frequently asked questions', 'Assess My Property', 'Related guides', '/apartment-security-system-maintenance-nairobi/#assess-property']) {
    if (!html.includes(required)) errors.push('Missing "' + required + '" in ' + route);
  }
  if (!html.includes('"@type":"FAQPage"')) errors.push('Missing FAQPage structured data: ' + route);
}
const sitemap = fs.existsSync(path.join(root, 'sitemap.xml')) ? fs.readFileSync(path.join(root, 'sitemap.xml'), 'utf8') : '';
if (!sitemap) errors.push('Missing sitemap.xml');
for (const route of routes) if (!sitemap.includes('<loc>' + site + route + '</loc>')) errors.push('Missing sitemap URL: ' + route);
const robots = fs.existsSync(path.join(root, 'robots.txt')) ? fs.readFileSync(path.join(root, 'robots.txt'), 'utf8') : '';
if (!robots.includes('Sitemap: ' + site + '/sitemap.xml')) errors.push('robots.txt does not reference sitemap.xml');
if (errors.length) {
  console.error('SEO validation failed:\\n- ' + errors.join('\\n- '));
  process.exit(1);
}
console.log('SEO validation passed for ' + routes.length + ' routes, article FAQs, assessment CTAs, related links, canonicals, sitemap and robots.txt.');
