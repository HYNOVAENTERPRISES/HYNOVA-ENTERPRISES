import { AppView } from '../types';

type ArticleMetadata = { title: string; description: string };

const SITE_URL = 'https://hynovaenterprises.com';
const DEFAULT_IMAGE = `${SITE_URL}/hynova-email-logo.webp`;

const metadataByView: Partial<Record<AppView, { title: string; description: string; path: string }>> = {
  home: {
    title: 'HYNOVA Enterprises | Property Technology & Technical Solutions in Kenya',
    description: 'HYNOVA designs, installs and maintains CCTV, networking, access control, electric fencing, gate automation, solar and smart property technology solutions in Kenya.',
    path: '/',
  },
  solutions: {
    title: 'Property Technology Solutions in Kenya | HYNOVA Enterprises',
    description: 'Explore HYNOVA property technology solutions, including CCTV surveillance, networking, solar, access control, intercoms, electric fencing, automated gates and smart home systems.',
    path: '/solutions/',
  },
  'how-it-works': {
    title: 'How HYNOVA Works | Assessment, Quotation & Project Delivery',
    description: 'See how HYNOVA assesses property technology requirements, prepares quotations, sources equipment and coordinates vetted specialist contractors for approved projects.',
    path: '/how-it-works/',
  },
  about: {
    title: 'About HYNOVA Enterprises | LIMITLESS ACCESS',
    description: 'Learn about HYNOVA Enterprises, a property technology and technical solutions partner coordinating equipment sourcing and specialist project delivery in Kenya.',
    path: '/about/',
  },
  'our-story': {
    title: 'Our Story | HYNOVA Enterprises Kenya – Property Technology & Project Delivery',
    description: 'Discover HYNOVA Enterprises, Kenya’s property technology and project execution partner. Coordinated technical solutions for property owners at home and abroad.',
    path: '/our-story/',
  },
  contact: {
    title: 'Contact HYNOVA Enterprises | Property Technology Support in Kenya',
    description: 'Contact HYNOVA Enterprises to discuss CCTV, networking, solar, access control, gate automation and other property technology requirements.',
    path: '/contact/',
  },
  'technician-apply': {
    title: 'Join HYNOVA | Technical Contractor Applications',
    description: 'Register your interest in working with HYNOVA as a vetted specialist contractor for property technology and technical service projects.',
    path: '/join/',
  },
  resources: {
    title: 'Property Technology Resources & Guides | HYNOVA Enterprises',
    description: 'Read practical guides for property owners and managers on CCTV maintenance, access control, intercoms, automated gates and coordinated property security systems.',
    path: '/resources/',
  },
  'security-maintenance': {
    title: 'Apartment Security System Maintenance in Nairobi | HYNOVA',
    description: 'HYNOVA coordinates assessment, repairs, upgrades and planned maintenance for CCTV, access control, intercoms, electric fencing and automated gates in Nairobi and surrounding areas.',
    path: '/apartment-security-system-maintenance-nairobi/',
  },
};

function setMeta(selector: string, attribute: string, value: string) {
  let element = document.head.querySelector(selector) as HTMLMetaElement | null;
  if (!element) {
    element = document.createElement('meta');
    const match = selector.match(/\[(name|property)="([^"]+)"\]/);
    if (match) element.setAttribute(match[1], match[2]);
    document.head.appendChild(element);
  }
  element.setAttribute(attribute, value);
}

export function applySeoMetadata(view: AppView, slug: string, article?: ArticleMetadata) {
  const base = metadataByView[view] || metadataByView.home!;
  const isArticle = view === 'resource-article';
  const path = isArticle ? `/resources/${encodeURIComponent(slug)}/` : base.path;
  const title = isArticle && article ? `${article.title} | HYNOVA Enterprises` : base.title;
  const description = isArticle && article ? article.description : base.description;
  const canonical = `${SITE_URL}${path}`;

  document.title = title;
  setMeta('meta[name="description"]', 'content', description);
  setMeta('meta[name="robots"]', 'content', 'index,follow,max-image-preview:large');
  setMeta('meta[property="og:type"]', 'content', 'website');
  setMeta('meta[property="og:site_name"]', 'content', 'HYNOVA Enterprises');
  setMeta('meta[property="og:title"]', 'content', title);
  setMeta('meta[property="og:description"]', 'content', description);
  setMeta('meta[property="og:url"]', 'content', canonical);
  setMeta('meta[property="og:image"]', 'content', DEFAULT_IMAGE);
  setMeta('meta[name="twitter:card"]', 'content', 'summary_large_image');
  setMeta('meta[name="twitter:title"]', 'content', title);
  setMeta('meta[name="twitter:description"]', 'content', description);
  setMeta('meta[name="twitter:image"]', 'content', DEFAULT_IMAGE);

  let canonicalLink = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!canonicalLink) {
    canonicalLink = document.createElement('link');
    canonicalLink.rel = 'canonical';
    document.head.appendChild(canonicalLink);
  }
  canonicalLink.href = canonical;

  const graph: Record<string, unknown>[] = [
    {
      '@type': 'Organization',
      '@id': `${SITE_URL}/#organization`,
      name: 'HYNOVA Enterprises Ltd.',
      url: SITE_URL,
      slogan: 'LIMITLESS ACCESS',
      logo: `${SITE_URL}/hynova-logo.svg`,
      telephone: '+254727547310',
      email: 'info@hynovaenterprises.com',
    },
    {
      '@type': 'LocalBusiness',
      '@id': `${SITE_URL}/#localbusiness`,
      name: 'HYNOVA Enterprises',
      url: SITE_URL,
      image: DEFAULT_IMAGE,
      telephone: '+254727547310',
      address: { '@type': 'PostalAddress', addressLocality: 'Nairobi', addressCountry: 'KE' },
      parentOrganization: { '@id': `${SITE_URL}/#organization` },
    },
    {
      '@type': view === 'our-story' ? 'AboutPage' : 'WebPage',
      '@id': `${canonical}#webpage`,
      url: canonical,
      name: title,
      description,
      isPartOf: { '@id': `${SITE_URL}/#website` },
      about: { '@id': `${SITE_URL}/#organization` },
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
        ...(isArticle
          ? [{ '@type': 'ListItem', position: 2, name: 'Resources', item: `${SITE_URL}/resources/` }, { '@type': 'ListItem', position: 3, name: article?.title || 'Resource guide', item: canonical }]
          : path === '/' ? [] : [{ '@type': 'ListItem', position: 2, name: title.split('|')[0].trim(), item: canonical }]),
      ],
    },
  ];
  if (view === 'solutions') {
    graph.push(...[
      ['CCTV surveillance and security systems', 'Assessment, equipment sourcing and coordinated installation of CCTV surveillance systems.'],
      ['Networking and connectivity', 'Property networking and connectivity infrastructure solutions.'],
      ['Solar and energy solutions', 'Solar and backup energy solutions for homes and businesses.'],
      ['Access control and intercom systems', 'Access control and intercom solutions for managed properties.'],
      ['Electric fencing and automated gates', 'Electric fencing and gate automation project coordination.'],
      ['Smart home automation', 'Smart home automation and property technology solutions.'],
    ].map(([name, description]) => ({
      '@type': 'Service',
      name,
      description,
      provider: { '@id': `${SITE_URL}/#organization` },
      areaServed: ['Nairobi County', 'Kiambu County', 'Kajiado County'].map((name) => ({ '@type': 'AdministrativeArea', name })),
    })));
  }

  let schema = document.getElementById('hynova-seo-jsonld') as HTMLScriptElement | null;
  if (!schema) {
    schema = document.createElement('script');
    schema.id = 'hynova-seo-jsonld';
    schema.type = 'application/ld+json';
    document.head.appendChild(schema);
  }
  schema.textContent = JSON.stringify({ '@context': 'https://schema.org', '@graph': graph });
}
