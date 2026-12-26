import fs from 'node:fs';
import path from 'node:path';

const SITE = 'https://hynovaenterprises.com';
const image = `${SITE}/hynova-email-logo.webp`;

const pages = [
  {
    path: '/',
    title: 'HYNOVA Enterprises | Property Technology & Technical Solutions in Kenya',
    description: 'HYNOVA designs, installs and maintains CCTV, networking, access control, electric fencing, gate automation, solar and smart property technology solutions in Kenya.',
    heading: 'Property technology and technical solutions, coordinated with care.',
    intro: 'HYNOVA Enterprises helps homes, apartments, businesses, schools and commercial properties access CCTV surveillance, networking, access control, intercoms, electric fencing, gate automation, solar and smart home solutions.',
    sections: [
      ['A coordinated technical solutions partner', 'HYNOVA reviews your requirements, prepares a quotation, and after approval and payment sources equipment and coordinates vetted specialist contractors to deliver the agreed project.'],
      ['From requirements to delivery', 'Share your property and technical requirements, review the proposed scope and quotation, approve the project, and let HYNOVA coordinate the agreed work and handover.'],
    ],
  },
  {
    path: '/solutions/',
    title: 'Property Technology Solutions in Kenya | HYNOVA Enterprises',
    description: 'Explore HYNOVA property technology solutions, including CCTV surveillance, networking, solar, access control, intercoms, electric fencing, automated gates and smart home systems.',
    heading: 'Property technology solutions',
    intro: 'Explore coordinated technical solutions for residential, commercial and institutional properties.',
    sections: [
      ['Security and surveillance', 'Plan CCTV coverage around entrances, shared spaces, parking and operational needs. HYNOVA can coordinate assessment, equipment sourcing and specialist delivery for CCTV, access control, intercoms, electric fencing and automated gates.'],
      ['Networking and connectivity', 'Reliable property systems depend on suitable network coverage, structured cabling, equipment placement and secure administration. We coordinate networking requirements for homes, apartments, offices, schools and commercial properties.'],
      ['Solar and energy solutions', 'Solar and backup-energy projects should begin with an understanding of loads, usage patterns, site conditions and continuity requirements. HYNOVA helps define the scope and coordinate the required equipment and specialist work.'],
      ['Smart property and electrical technology', 'Smart home automation and related electrical solutions should fit the property, its users and existing infrastructure. We help organise requirements, quotation and coordinated project delivery.'],
      ['How a solution is delivered', 'HYNOVA reviews the requirement, prepares a quotation, and after customer approval and payment sources the agreed equipment and coordinates vetted specialist contractors. The customer works with HYNOVA as the project delivery partner.'],
    ],
  },
  {
    path: '/how-it-works/',
    title: 'How HYNOVA Works | Assessment, Quotation & Project Delivery',
    description: 'See how HYNOVA assesses property technology requirements, prepares quotations, sources equipment and coordinates vetted specialist contractors for approved projects.',
    heading: 'How HYNOVA works',
    intro: 'A clear process helps customers understand the proposed work, costs and next steps before a project begins.',
    sections: [
      ['1. Share your property requirements', 'Tell us the property type and location, the systems already installed, the issue you want to solve and the outcome you need. Photos, existing equipment details and access arrangements can help clarify the initial scope.'],
      ['2. Assessment and scope definition', 'Where the work requires site verification, HYNOVA can arrange an assessment to understand the installation environment, compatibility, coverage, infrastructure and materials required. The scope should identify what is included and any assumptions or exclusions.'],
      ['3. Receive and review a quotation', 'HYNOVA prepares a quotation for the proposed work. Review the equipment, service scope, costs, payment terms and any dependencies. Work proceeds only after the customer approves the quotation and makes the agreed payment.'],
      ['4. Equipment sourcing and specialist coordination', 'After approval and payment, HYNOVA sources the agreed equipment and coordinates vetted specialist contractors appropriate to the project. HYNOVA remains the customer-facing project partner.'],
      ['5. Delivery, checks and handover', 'The agreed work is coordinated at the property, relevant system checks are completed within the approved scope, and the customer receives a handover of the completed work and any agreed operating information.'],
      ['Changes and additional work', 'If site conditions or customer requirements change the approved scope, the additional work and any cost implications should be clarified and approved before proceeding.'],
    ],
  },
  {
    path: '/about/',
    title: 'About HYNOVA Enterprises | LIMITLESS ACCESS',
    description: 'Learn about HYNOVA Enterprises, a property technology and technical solutions partner coordinating equipment sourcing and specialist project delivery in Kenya.',
    heading: 'About HYNOVA Enterprises',
    intro: 'HYNOVA Enterprises is a property technology and technical solutions company focused on making access to technical services simpler, more accessible and reliable.',
    sections: [
      ['Who we are', 'HYNOVA Enterprises is a Kenya-focused property technology and technical solutions company. We help homeowners, apartment managers, businesses, schools, developers and property professionals organise the technical systems their properties depend on.'],
      ['What we do', 'Our solution areas include CCTV surveillance, networking and connectivity, access control, intercom systems, electric fencing, automated gates, solar and energy solutions, smart home automation and related property technical work.'],
      ['How we work with customers', 'HYNOVA is the customer-facing project and delivery partner. We understand the requirement, prepare a quotation, and after the customer approves and pays, source the agreed equipment and coordinate vetted specialist contractors to deliver the project.'],
      ['A coordinated approach', 'Property technology often involves connected equipment, infrastructure, site conditions and different specialist skills. A coordinated scope, clear quotation, managed delivery and useful handover help customers make informed decisions.'],
      ['LIMITLESS ACCESS', 'Our brand promise reflects our aim to make accessing, sourcing and coordinating property technology and technical solutions simpler, more accessible and reliable.'],
    ],
  },
  {
    path: '/our-story/',
    title: 'Our Story | HYNOVA Enterprises Kenya – Property Technology & Project Delivery',
    description: 'Discover HYNOVA Enterprises, Kenya’s property technology and project execution partner. Coordinated technical solutions for property owners at home and abroad.',
    heading: 'Your property. Our responsibility. Your peace of mind.',
    intro: 'Distance should never come between you and the confidence of knowing your property in Kenya is in good hands. HYNOVA Enterprises brings property owners, technology, equipment sourcing and vetted specialist contractors together through one coordinated project-delivery experience.',
    sections: [
      ['The problem we solve', 'Property projects can become difficult when owners must independently find technicians, compare equipment, coordinate suppliers, arrange access and follow up on work. For owners living abroad, distance can make every decision and update feel harder.'],
      ['A better way to get property work done', 'HYNOVA was built around a simple idea: make property technology and technical services easier to access, manage and trust. We take the customer-facing role in understanding requirements, preparing quotations and coordinating approved work.'],
      ['One accountable partner', 'Customers receive a quotation from HYNOVA. Once the quotation is approved and the agreed payment is made, HYNOVA sources the required equipment and coordinates vetted specialist contractors for the approved scope. Customers work with HYNOVA as their project-delivery partner.'],
      ['Technology with purpose', 'We help identify and coordinate solutions that address actual property needs, including surveillance, access, connectivity, energy and automation. Equipment choices and project scope should fit the site, intended use and approved requirements.'],
      ['Confidence across distance', 'For Kenyans living in the diaspora and other international property owners, HYNOVA provides a local coordination point for approved property technology projects in Kenya. Clear scope, communication and agreed updates help customers stay connected without needing to manage every supplier or technician independently.'],
      ['Solutions for property owners in Kenya', 'We support homeowners, apartment managers, property developers, businesses, schools and commercial property teams with coordinated property technology and technical installation projects.'],
      ['Property solutions for Kenyans abroad', 'Whether you are in the United Kingdom, Canada, the United States, Australia or elsewhere, you can discuss a property requirement in Kenya, review a quotation and approve the agreed project before coordinated delivery begins.'],
      ['Our service categories', 'HYNOVA coordinates CCTV and security surveillance, access control and intercoms, networking and connectivity, electric fencing and gate automation, solar and energy solutions, smart home automation and related property technical projects.'],
      ['What makes HYNOVA different', 'Our focus is not simply to pass along a technician’s contact. We organise the customer journey around a defined requirement, a quotation, approved equipment and scope, vetted specialist contractors and coordinated delivery.'],
      ['Our promise', 'Your property deserves more than a contact number. It deserves a clear process and a partner that takes responsibility for coordinating the agreed outcome. HYNOVA Enterprises. LIMITLESS ACCESS.'],
    ],
  },
  {
    path: '/contact/',
    title: 'Contact HYNOVA Enterprises | Property Technology Support in Kenya',
    description: 'Contact HYNOVA Enterprises to discuss CCTV, networking, solar, access control, gate automation and other property technology requirements.',
    heading: 'Contact HYNOVA Enterprises',
    intro: 'Discuss your property technology or technical service requirements with HYNOVA.',
    sections: [
      ['Speak with our team', 'Call 0727 547 310 or email info@hynovaenterprises.com. Share your property location, the systems involved and the support you need.'],
      ['Request a quotation', 'HYNOVA will review the requirements and advise on assessment, scope, quotation and next steps.'],
    ],
  },
  {
    path: '/join/',
    title: 'Join HYNOVA | Technical Contractor Applications',
    description: 'Register your interest in working with HYNOVA as a vetted specialist contractor for property technology and technical service projects.',
    heading: 'Join HYNOVA',
    intro: 'HYNOVA welcomes applications from technical professionals and specialist contractors interested in relevant project opportunities.',
    sections: [
      ['Who should apply', 'HYNOVA welcomes applications from technical professionals and specialist contracting businesses with relevant experience in CCTV and security systems, networking, access control, intercoms, electric fencing, gate automation, solar, electrical work and related property technology services.'],
      ['Information to prepare', 'Applicants should provide accurate contact details, service locations, areas of technical capability, relevant experience, business information where applicable and supporting credentials or examples of completed work. Do not submit confidential customer information without permission.'],
      ['Review and vetting', 'Applications are reviewed for relevance, experience, service capability and supporting information. Submission does not guarantee acceptance, employment, a contract or allocation of projects.'],
      ['Working on coordinated projects', 'Where a specialist is considered suitable and vetted for relevant work, HYNOVA may coordinate that contractor as part of a customer-approved project. Project scope, availability and commercial terms are agreed separately.'],
    ],
  },
  {
    path: '/resources/',
    title: 'Property Technology Resources & Guides | HYNOVA Enterprises',
    description: 'Read practical guides for property owners and managers on CCTV maintenance, access control, intercoms, automated gates and coordinated property security systems.',
    heading: 'Resources for better-managed properties',
    intro: 'Practical guides for property owners, apartment managers and businesses maintaining CCTV, access control, intercoms, automated gates and other technical systems.',
    sections: [
      ['CCTV and surveillance', 'Guidance on camera condition, recording, storage, power, network access and responsible footage access.'],
      ['Property security maintenance', 'Planning considerations for inspection schedules, fault reporting, quotation approvals and service records.'],
      ['Gates and access control', 'Practical checks for automated gates, intercoms, access readers and connected entrance systems.'],
    ],
  },
  {
    path: '/apartment-security-system-maintenance-nairobi/',
    title: 'Apartment Security System Maintenance in Nairobi | HYNOVA',
    description: 'HYNOVA coordinates assessment, repairs, upgrades and planned maintenance for CCTV, access control, intercoms, electric fencing and automated gates in Nairobi and surrounding areas.',
    heading: 'Apartment Security System Maintenance in Nairobi',
    intro: 'Keep your property’s CCTV, access control, intercoms, electric fencing and automated gates working as intended. HYNOVA coordinates technical assessment, repairs, upgrades and planned maintenance across Nairobi and surrounding areas.',
    sections: [
      ['Support for managed properties', 'HYNOVA helps apartment blocks, residential estates, commercial buildings, schools and landlords organise technical assessment and maintenance work.'],
      ['From assessment to coordinated delivery', 'Share the property location and installed systems, arrange an assessment where required, review the quotation, and approve the agreed scope before HYNOVA coordinates equipment sourcing and vetted specialist contractors.'],
    ],
  },
  {
    path: '/resources/apartment-cctv-maintenance-kenya/',
    title: "Apartment CCTV Maintenance in Kenya: A Property Manager's Checklist | HYNOVA",
    description: 'A practical guide to inspecting CCTV cameras, recording, storage, power, network access and privacy in apartment buildings.',
    heading: "Apartment CCTV Maintenance in Kenya: A Property Manager's Checklist",
    intro: 'A CCTV system needs more than working cameras. Property managers should check that images are clear, recordings are being stored, authorised users can retrieve footage and faults are documented for follow-up.',
    sections: [
      ['Start with a system inventory', 'Record camera locations, recorder models, storage devices, power supplies, network equipment, user access and the person responsible for each component.'],
      ['Check camera condition and recording', 'Review image clarity, night visibility, obstructions, mounting, recording schedules, timestamps, storage health and authorised playback.'],
      ['Document faults and follow-up', 'Maintain a log of faults, dates, affected areas, actions taken, parts replaced and outstanding issues. Persistent faults may require technical assessment.'],
    ],
  },
  {
    path: '/resources/apartment-security-maintenance-plan/',
    title: 'What Should an Apartment Security-System Maintenance Plan Include? | HYNOVA',
    description: 'Understand the checks, reporting, response arrangements and service scope to consider for apartment CCTV, access control, intercoms and perimeter systems.',
    heading: 'What Should an Apartment Security-System Maintenance Plan Include?',
    intro: 'A useful maintenance plan makes it clear which systems are covered, what is inspected, how faults are reported, who approves repairs and how completed work is recorded.',
    sections: [
      ['List the systems covered', 'Identify CCTV, video intercoms, access readers, electric fencing, gate motors, barriers, network equipment and supporting power components.'],
      ['Define inspections and escalation', 'Set inspection frequency according to system criticality, environment, manufacturer guidance, usage and observed fault history.'],
      ['Clarify approvals and records', 'Specify how quotations are approved and retain reports of systems checked, faults identified, work completed, parts used and recommended follow-up.'],
    ],
  },
  {
    path: '/resources/automatic-gate-intercom-maintenance/',
    title: 'Automatic Gate and Intercom Maintenance for Residential Estates | HYNOVA',
    description: 'Common checks and planning considerations for automated gates, access control and intercom systems in managed residential properties.',
    heading: 'Automatic Gate and Intercom Maintenance for Residential Estates',
    intro: 'A residential entrance may rely on several connected components. A fault in a gate motor, access reader, intercom, power supply or safety device can affect the entire entry process.',
    sections: [
      ['Understand the full entrance system', 'A vehicle entrance may include a gate leaf, motor, control board, safety devices, remote controls, access reader, intercom and power supply.'],
      ['Review access and communication', 'Check authorised remotes, cards, keypads, visitor-entry procedures, intercom communication and door or gate release.'],
      ['Plan repairs and upgrades', 'Assess the existing installation and compatibility before replacing motors, intercoms or other connected components.'],
    ],
  },
  {
    path: '/resources/property-security-systems-coordination/',
    title: 'How to Coordinate CCTV, Access Control and Perimeter Security in One Property | HYNOVA',
    description: 'A guide for property managers planning connected security systems, maintenance responsibilities, privacy and contractor coordination.',
    heading: 'How to Coordinate CCTV, Access Control and Perimeter Security in One Property',
    intro: 'CCTV, access control, intercoms and perimeter systems serve different purposes. Coordinating them starts with understanding the property, defining the role of each system and planning how faults and maintenance will be handled.',
    sections: [
      ['Begin with property requirements', 'Map entrances, shared spaces, parking, boundaries, staff workflows and visitor processes. Identify the problems the systems need to address before selecting equipment.'],
      ['Address privacy and access governance', 'Define who can view footage, manage credentials and retrieve records. Camera placement and retention should follow applicable privacy obligations and legitimate operational needs.'],
      ['Coordinate contractors and records', 'Keep a shared equipment register, approved scope, site access process, work reports and handover documentation.'],
    ],
  },
];

const resourceExtras = {
  '/resources/apartment-cctv-maintenance-kenya/': { faqs: [['How often should apartment CCTV systems be checked?', 'The right inspection frequency depends on system criticality, environment, usage, manufacturer guidance and previous faults. Property managers should establish a documented schedule and review it when recurring issues appear.'], ['Why can a CCTV camera show a live image but have no recording?', 'Live viewing and recording are separate functions. Recording schedules, storage health, recorder configuration, power and network connections should be checked rather than assuming that a visible camera is recording.'], ['When should an apartment CCTV system receive a technical assessment?', 'Recurring offline cameras, missing recordings, poor night images, recorder faults or repeated network interruptions are reasons to arrange a technical assessment.']], related: ['apartment-security-maintenance-plan', 'property-security-systems-coordination'] },
  '/resources/apartment-security-maintenance-plan/': { faqs: [['What should an apartment security maintenance plan cover?', 'It should identify the systems included, inspection scope and frequency, fault reporting and escalation, quotation approvals, service records and responsibilities for follow-up.'], ['Should repairs be included in routine maintenance?', 'Routine inspections and corrective repairs should be distinguished. Replacement parts or additional work should be scoped and approved through the agreed quotation process before proceeding.'], ['Can one maintenance plan cover CCTV, gates and access control?', 'Yes. A coordinated plan can cover multiple systems, provided each system has a defined inspection scope, responsible contacts and clear reporting and approval arrangements.']], related: ['apartment-cctv-maintenance-kenya', 'automatic-gate-intercom-maintenance'] },
  '/resources/automatic-gate-intercom-maintenance/': { faqs: [['What should be checked when an automatic gate stops working reliably?', 'The gate mechanism, motor, control board, power supply, safety devices, access controls and operating environment may all need assessment. Safety-related checks should be handled by an appropriately qualified specialist.'], ['Why might an intercom work while the gate release does not?', 'Communication and release functions may depend on different wiring, relays, power supplies or control components. The full connected entrance system should be checked.'], ['Should a gate motor be replaced before checking compatibility?', 'No. The existing gate, motor capacity, control equipment, safety devices and operating conditions should be assessed before selecting replacement equipment.']], related: ['apartment-security-maintenance-plan', 'property-security-systems-coordination'] },
  '/resources/property-security-systems-coordination/': { faqs: [['Can CCTV, access control and intercom systems work together?', 'They can be coordinated or integrated where equipment, network, power and protocols are compatible. Compatibility should be confirmed and tested rather than assumed.'], ['Who should manage maintenance across several security contractors?', 'The property owner or manager should define a clear coordination and approval process, keep a shared equipment register and retain work reports. HYNOVA can act as the customer-facing project partner for an agreed coordinated scope.'], ['What should be considered before upgrading an existing property security system?', 'Review property requirements, existing equipment, coverage, network and power capacity, privacy obligations, compatibility, budget and maintenance arrangements before approving an upgrade.']], related: ['apartment-cctv-maintenance-kenya', 'automatic-gate-intercom-maintenance'] }
};
const fullArticleSections = {
  'apartment-cctv-maintenance-kenya': [["Start with a system inventory","Record camera locations, recorder models, storage devices, power supplies, network equipment, user access and the person responsible for each component. Keep equipment details and administrator access in a secure register."],["Check camera condition and coverage","Review image clarity, focus, night visibility, obstructions, mounting, water ingress and whether each camera still covers its intended shared area. Camera placement should respect privacy and avoid unnecessary intrusion into private spaces."],["Confirm recording and playback","Check recording schedules, timestamps, storage health and whether authorised staff can retrieve footage when legitimately required. Test playback rather than assuming that a live camera is recording."],["Review power and connectivity","Inspect power supplies, network links, connectors and backup arrangements. Repeated outages may point to a wider electrical or network issue rather than a failed camera."],["Document faults and follow-up","Maintain a log of faults, dates, affected areas, actions taken, parts replaced and outstanding issues. Use a defined escalation process and ensure administrator credentials are handled securely."],["When to request specialist support","Persistent recording gaps, multiple offline cameras, damaged cabling, recorder failures or recurring network problems may require technical assessment. HYNOVA can coordinate an assessment and quotation for the agreed scope."]],
  'apartment-security-maintenance-plan': [["List the systems covered","Identify CCTV, video intercoms, access readers, electric fencing, gate motors, barriers, network equipment and supporting power components. State which equipment is included and which is excluded."],["Define the inspection schedule","Set inspection frequency according to system criticality, environment, manufacturer guidance, usage and observed fault history. Avoid adopting a one-size-fits-all schedule without reviewing the property."],["Agree fault reporting and escalation","Specify who reports faults, what information is needed, how urgent faults are classified and how updates are communicated to the property manager or committee."],["Clarify parts and quotation approvals","Separate routine inspection work from repairs requiring replacement parts or additional labour. Agree how quotations are submitted and who authorises extra work before it begins."],["Require clear service records","Reports should record systems checked, faults identified, work completed, parts used, limitations and recommended follow-up. Keep records accessible to authorised property representatives."],["Review the arrangement","Use recurring faults and service reports to decide whether equipment needs upgrading, replacement or a change in maintenance frequency. HYNOVA can help coordinate a multi-system scope for an apartment or commercial property."]],
  'automatic-gate-intercom-maintenance': [["Understand the full entrance system","A vehicle entrance may include a gate leaf, motor, control board, safety devices, remote controls, access reader, intercom and power supply. A fault in one component can affect the whole entrance."],["Observe gate movement and safety","Look for unusual noise, jerky movement, misalignment, damaged tracks or hinges and signs of impact. Safety devices and emergency release arrangements should be checked by an appropriately qualified specialist."],["Review access devices","Check the operation of authorised remotes, cards, keypads and visitor-entry procedures. Remove access credentials that are no longer required and protect administrator accounts."],["Test intercom communication","Check audio or video quality, call routing, door or gate release and communication at the relevant units or security desk. Confirm compatibility before replacing individual components."],["Keep a fault and incident log","Record intermittent failures, dates, power interruptions, damaged remotes, forced operation and repairs. Patterns can help identify whether the cause is electrical, mechanical, environmental or configuration-related."],["Plan repairs and upgrades","Before replacing a motor or intercom, assess the existing installation and compatibility. HYNOVA can coordinate the assessment, quotation, equipment sourcing and specialist delivery for the agreed project."]],
  'property-security-systems-coordination': [["Begin with the property operating requirements","Map entrances, shared spaces, parking, boundaries, staff workflows and visitor processes. Identify the problems the systems need to address before selecting equipment."],["Give each system a clear role","CCTV supports visual monitoring and recorded evidence; access control manages authorised entry; intercoms support visitor communication; and perimeter systems form part of boundary protection. No single system replaces all the others."],["Check compatibility and connectivity","Review network capacity, power, device protocols, recorder compatibility and administrator access. Integration should be tested rather than assumed based on product descriptions."],["Address privacy and access governance","Define who can view footage, manage credentials and retrieve records. Camera placement and retention should follow applicable privacy obligations and the property's legitimate operational needs."],["Coordinate contractors and records","Keep a shared equipment register, approved scope, site access process, work reports and handover documentation. A single coordination point can reduce gaps between different technical providers."],["Plan maintenance as part of the design","Consider how faults will be reported, who will assess them, how quotations are approved and how replacement parts are sourced. HYNOVA coordinates these steps as the customer-facing project partner for agreed property technology work."]],
};
const resourceTitles = { 'apartment-cctv-maintenance-kenya': "Apartment CCTV Maintenance in Kenya: A Property Manager's Checklist", 'apartment-security-maintenance-plan': 'What Should an Apartment Security-System Maintenance Plan Include?', 'automatic-gate-intercom-maintenance': 'Automatic Gate and Intercom Maintenance for Residential Estates', 'property-security-systems-coordination': 'How to Coordinate CCTV, Access Control and Perimeter Security in One Property' };
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

const normalisePath = (value) => value.endsWith('/') ? value : `${value}/`;
const templatePath = path.resolve('dist/index.html');
if (!fs.existsSync(templatePath)) throw new Error('dist/index.html is missing. Run the Vite build first.');
const template = fs.readFileSync(templatePath, 'utf8');

function pageHtml(page) {
  const canonical = `${SITE}${normalisePath(page.path)}`;
  const extra = resourceExtras[page.path];
  const articleSections = extra ? fullArticleSections[page.path.split('/').filter(Boolean).pop()] : null;
  const renderedSections = articleSections || page.sections;
  const faqHtml = extra ? '<section id="article-faqs"><h2>Frequently asked questions</h2>' + extra.faqs.map(([q,a]) => '<details><summary>' + escapeHtml(q) + '</summary><p>' + escapeHtml(a) + '</p></details>').join('') + '</section>' : '';
  const relatedHtml = extra ? '<nav aria-label="Related guides"><h2>Related guides</h2><ul>' + extra.related.map((slug) => '<li><a href="/resources/' + slug + '/">' + escapeHtml(resourceTitles[slug]) + '</a></li>').join('') + '</ul></nav>' : '';
  const assessmentCta = extra ? '<section><h2>Need help assessing your property security systems?</h2><p>Share your property location, existing systems and the issues you are experiencing. HYNOVA will review your requirements and advise on the appropriate assessment and next steps.</p><p><a href="/apartment-security-system-maintenance-nairobi/#assess-property">Assess My Property</a></p></section>' : '';
  const storyCta = page.path === '/our-story/' ? '<section><h2>Planning a property project in Kenya?</h2><p>Tell HYNOVA what you need, where the property is located and how we can help coordinate the approved work.</p><p><a href="/contact/">Request a quotation</a> · <a href="/solutions/">Explore property technology solutions</a> · <a href="/apartment-security-system-maintenance-nairobi/">Property security maintenance</a></p></section>' : '';
  const aboutStoryCta = page.path === '/about/' ? '<section><h2>Discover the HYNOVA approach</h2><p>Learn how HYNOVA coordinates property technology and project delivery for customers in Kenya and abroad.</p><p><a href="/our-story/">Learn More About HYNOVA</a></p></section>' : '';
  const body = '<main id="seo-prerendered" class="seo-fallback"><article><p class="seo-eyebrow">HYNOVA ENTERPRISES · LIMITLESS ACCESS</p><h1>' + escapeHtml(page.heading) + '</h1><p class="seo-intro">' + escapeHtml(page.intro) + '</p>' + renderedSections.map(([heading, paragraph]) => '<section><h2>' + escapeHtml(heading) + '</h2><p>' + escapeHtml(paragraph) + '</p></section>').join('') + aboutStoryCta + storyCta + faqHtml + assessmentCta + relatedHtml + '<p><a href="/contact/">Contact HYNOVA</a> · <a href="/solutions/">Explore solutions</a> · <a href="/resources/">Read resources</a></p></article></main>';
  const graph = [
    { '@type': 'Organization', '@id': `${SITE}/#organization`, name: 'HYNOVA Enterprises Ltd.', url: SITE, slogan: 'LIMITLESS ACCESS', logo: `${SITE}/hynova-logo.svg`, telephone: '+254727547310', email: 'info@hynovaenterprises.com' },
    { '@type': 'LocalBusiness', '@id': `${SITE}/#localbusiness`, name: 'HYNOVA Enterprises', url: SITE, image, telephone: '+254727547310', address: { '@type': 'PostalAddress', addressLocality: 'Nairobi', addressCountry: 'KE' }, parentOrganization: { '@id': `${SITE}/#organization` } },
    { '@type': page.path === '/our-story/' ? 'AboutPage' : 'WebPage', '@id': `${canonical}#webpage`, url: canonical, name: page.title, description: page.description, isPartOf: { '@id': `${SITE}/#website` }, about: { '@id': `${SITE}/#organization` } },
    { '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: SITE },
      ...(page.path === '/' ? [] : [{ '@type': 'ListItem', position: 2, name: page.heading, item: canonical }]),
    ] },
  ];
  if (page.path === '/solutions/') {
    for (const [name, description] of [
      ['CCTV surveillance and security systems', 'Assessment, equipment sourcing and coordinated installation of CCTV surveillance systems.'],
      ['Networking and connectivity', 'Property networking and connectivity infrastructure solutions.'],
      ['Solar and energy solutions', 'Solar and backup energy solutions for homes and businesses.'],
      ['Access control and intercom systems', 'Access control and intercom solutions for managed properties.'],
      ['Electric fencing and automated gates', 'Electric fencing and gate automation project coordination.'],
      ['Smart home automation', 'Smart home automation and property technology solutions.'],
    ]) graph.push({ '@type': 'Service', name, description, provider: { '@id': `${SITE}/#organization` }, areaServed: ['Nairobi County', 'Kiambu County', 'Kajiado County'].map((name) => ({ '@type': 'AdministrativeArea', name })) });
  }
  if (extra) graph.push({ '@type': 'FAQPage', mainEntity: extra.faqs.map(([question, answer]) => ({ '@type': 'Question', name: question, acceptedAnswer: { '@type': 'Answer', text: answer } })) });
  let html = template.replace(/<title>[^<]*<\/title>/, `<title>${escapeHtml(page.title)}</title>`);
  const upsertMeta = (attribute, key, value) => {
    const tag = `<meta ${attribute}="${key}" content="${escapeHtml(value)}" />`;
    const needle = `<meta ${attribute}="${key}"`;
    const position = html.indexOf(needle);
    if (position >= 0) {
      const tagEnd = html.indexOf('>', position) + 1;
      html = `${html.slice(0, position)}${tag}${html.slice(tagEnd)}`;
    } else {
      html = html.replace('</head>', `    ${tag}\n    <style>.js-enabled #seo-prerendered{display:none!important}</style>\n    <script>document.documentElement.classList.add('js-enabled');</script>\n  </head>`);
    }
  };
  upsertMeta('name', 'description', page.description);
  upsertMeta('name', 'robots', 'index,follow,max-image-preview:large');
  upsertMeta('property', 'og:type', 'website');
  upsertMeta('property', 'og:site_name', 'HYNOVA Enterprises');
  upsertMeta('property', 'og:title', page.title);
  upsertMeta('property', 'og:description', page.description);
  upsertMeta('property', 'og:url', canonical);
  upsertMeta('property', 'og:image', image);
  upsertMeta('name', 'twitter:card', 'summary_large_image');
  upsertMeta('name', 'twitter:title', page.title);
  upsertMeta('name', 'twitter:description', page.description);
  upsertMeta('name', 'twitter:image', image);
  html = html.replace('</head>', `<link rel="canonical" href="${canonical}" />\n    <script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c')}</script>\n  </head>`);
  // Keep the crawlable fallback outside React's managed root. createRoot() owns only the empty #root node, so the prerendered document remains available until the application has mounted.
  html = html.replace(/<div id="root"><\/div>/, `${body}<div id="root"></div>`);
  return html;
}

for (const page of pages) {
  const relative = page.path === '/' ? 'index.html' : path.join(page.path.replace(/^\//, ''), 'index.html');
  const destination = path.resolve('dist', relative);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.writeFileSync(destination, pageHtml(page), 'utf8');
}

const urls = pages.map((page) => `  <url><loc>${SITE}${normalisePath(page.path)}</loc></url>`).join('\n');
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
fs.writeFileSync(path.resolve('dist/sitemap.xml'), sitemap, 'utf8');
fs.writeFileSync(path.resolve('dist/robots.txt'), `User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${SITE}/sitemap.xml\n`, 'utf8');
console.log(`Generated ${pages.length} prerendered public routes, sitemap.xml and robots.txt.`);
