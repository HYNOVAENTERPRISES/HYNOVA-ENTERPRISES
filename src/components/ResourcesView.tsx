import React, { useEffect } from 'react';
import { ArrowRight, BookOpen, ChevronRight } from 'lucide-react';

export interface ResourceArticle {
  slug: string;
  title: string;
  description: string;
  category: string;
  intro: string;
  sections: { heading: string; paragraphs: string[]; bullets?: string[] }[];
  image?: { src: string; alt: string; width: number; height: number };
}

export const resourceArticles: ResourceArticle[] = [
  {
    slug: 'apartment-cctv-maintenance-kenya',
    image: { src: '/images/editorial/hynova-apartment-cctv-maintenance-1672.webp', alt: 'HYNOVA technician adjusting a wall-mounted CCTV camera on an apartment building exterior', width: 1672, height: 941 },
    title: "Apartment CCTV Maintenance in Kenya: A Property Manager's Checklist",
    description: 'A practical guide to inspecting CCTV cameras, recording, storage, power, network access and privacy in apartment buildings.',
    category: 'CCTV & Surveillance',
    intro: 'A CCTV system needs more than working cameras. Property managers should check that images are clear, recordings are being stored, authorised users can retrieve footage and faults are documented for follow-up.',
    sections: [
      { heading: 'Start with a system inventory', paragraphs: ['Record camera locations, recorder models, storage devices, power supplies, network equipment, user access and the person responsible for each component. Keep equipment details and administrator access in a secure register.'] },
      { heading: 'Check camera condition and coverage', paragraphs: ['Review image clarity, focus, night visibility, obstructions, mounting, water ingress and whether each camera still covers its intended shared area. Camera placement should respect privacy and avoid unnecessary intrusion into private spaces.'] },
      { heading: 'Confirm recording and playback', paragraphs: ['Check recording schedules, timestamps, storage health and whether authorised staff can retrieve footage when legitimately required. Test playback rather than assuming that a live camera is recording.'] },
      { heading: 'Review power and connectivity', paragraphs: ['Inspect power supplies, network links, connectors and backup arrangements. Repeated outages may point to a wider electrical or network issue rather than a failed camera.'] },
      { heading: 'Document faults and follow-up', paragraphs: ['Maintain a log of faults, dates, affected areas, actions taken, parts replaced and outstanding issues. Use a defined escalation process and ensure administrator credentials are handled securely.'] },
      { heading: 'When to request specialist support', paragraphs: ['Persistent recording gaps, multiple offline cameras, damaged cabling, recorder failures or recurring network problems may require technical assessment. HYNOVA can coordinate an assessment and quotation for the agreed scope.'] }
    ]
  },
  {
    slug: 'apartment-security-maintenance-plan',
    image: { src: '/images/editorial/hynova-apartment-security-maintenance-plan-1672.webp', alt: 'Black Kenyan property professional reviewing a planned security-system maintenance checklist at an apartment property', width: 1672, height: 941 },
    title: 'What Should an Apartment Security-System Maintenance Plan Include?',
    description: 'Understand the checks, reporting, response arrangements and service scope to consider for apartment CCTV, access control, intercoms and perimeter systems.',
    category: 'Property Management',
    intro: 'A useful maintenance plan makes it clear which systems are covered, what is inspected, how faults are reported, who approves repairs and how completed work is recorded.',
    sections: [
      { heading: 'List the systems covered', paragraphs: ['Identify CCTV, video intercoms, access readers, electric fencing, gate motors, barriers, network equipment and supporting power components. State which equipment is included and which is excluded.'] },
      { heading: 'Define the inspection schedule', paragraphs: ['Set inspection frequency according to system criticality, environment, manufacturer guidance, usage and observed fault history. Avoid adopting a one-size-fits-all schedule without reviewing the property.'] },
      { heading: 'Agree fault reporting and escalation', paragraphs: ['Specify who reports faults, what information is needed, how urgent faults are classified and how updates are communicated to the property manager or committee.'] },
      { heading: 'Clarify parts and quotation approvals', paragraphs: ['Separate routine inspection work from repairs requiring replacement parts or additional labour. Agree how quotations are submitted and who authorises extra work before it begins.'] },
      { heading: 'Require clear service records', paragraphs: ['Reports should record systems checked, faults identified, work completed, parts used, limitations and recommended follow-up. Keep records accessible to authorised property representatives.'] },
      { heading: 'Review the arrangement', paragraphs: ['Use recurring faults and service reports to decide whether equipment needs upgrading, replacement or a change in maintenance frequency. HYNOVA can help coordinate a multi-system scope for an apartment or commercial property.'] }
    ]
  },
  {
    slug: 'automatic-gate-intercom-maintenance',
    image: { src: '/images/editorial/hynova-automatic-gate-intercom-maintenance-1672.webp', alt: 'Black Kenyan technician inspecting an automated residential gate and intercom entrance system', width: 1672, height: 941 },
    title: 'Automatic Gate and Intercom Maintenance for Residential Estates',
    description: 'Common checks and planning considerations for automated gates, access control and intercom systems in managed residential properties.',
    category: 'Gates & Access Control',
    intro: 'A residential entrance may rely on several connected components. A fault in a gate motor, access reader, intercom, power supply or safety device can affect the entire entry process.',
    sections: [
      { heading: 'Understand the full entrance system', paragraphs: ['A vehicle entrance may include a gate leaf, motor, control board, safety devices, remote controls, access reader, intercom and power supply. A fault in one component can affect the whole entrance.'] },
      { heading: 'Observe gate movement and safety', paragraphs: ['Look for unusual noise, jerky movement, misalignment, damaged tracks or hinges and signs of impact. Safety devices and emergency release arrangements should be checked by an appropriately qualified specialist.'] },
      { heading: 'Review access devices', paragraphs: ['Check the operation of authorised remotes, cards, keypads and visitor-entry procedures. Remove access credentials that are no longer required and protect administrator accounts.'] },
      { heading: 'Test intercom communication', paragraphs: ['Check audio or video quality, call routing, door or gate release and communication at the relevant units or security desk. Confirm compatibility before replacing individual components.'] },
      { heading: 'Keep a fault and incident log', paragraphs: ['Record intermittent failures, dates, power interruptions, damaged remotes, forced operation and repairs. Patterns can help identify whether the cause is electrical, mechanical, environmental or configuration-related.'] },
      { heading: 'Plan repairs and upgrades', paragraphs: ['Before replacing a motor or intercom, assess the existing installation and compatibility. HYNOVA can coordinate the assessment, quotation, equipment sourcing and specialist delivery for the agreed project.'] }
    ]
  },
  {
    slug: 'property-security-systems-coordination',
    image: { src: '/images/editorial/hynova-property-security-coordination-1672.webp', alt: 'Black Kenyan technical professionals coordinating CCTV, access control and perimeter security at a residential property', width: 1672, height: 941 },
    title: 'How to Coordinate CCTV, Access Control and Perimeter Security in One Property',
    description: 'A guide for property managers planning connected security systems, maintenance responsibilities, privacy and contractor coordination.',
    category: 'Integrated Property Technology',
    intro: 'CCTV, access control, intercoms and perimeter systems serve different purposes. Coordinating them starts with understanding the property, defining the role of each system and planning how faults and maintenance will be handled.',
    sections: [
      { heading: 'Begin with the property operating requirements', paragraphs: ['Map entrances, shared spaces, parking, boundaries, staff workflows and visitor processes. Identify the problems the systems need to address before selecting equipment.'] },
      { heading: 'Give each system a clear role', paragraphs: ['CCTV supports visual monitoring and recorded evidence; access control manages authorised entry; intercoms support visitor communication; and perimeter systems form part of boundary protection. No single system replaces all the others.'] },
      { heading: 'Check compatibility and connectivity', paragraphs: ['Review network capacity, power, device protocols, recorder compatibility and administrator access. Integration should be tested rather than assumed based on product descriptions.'] },
      { heading: 'Address privacy and access governance', paragraphs: ['Define who can view footage, manage credentials and retrieve records. Camera placement and retention should follow applicable privacy obligations and the property\'s legitimate operational needs.'] },
      { heading: 'Coordinate contractors and records', paragraphs: ['Keep a shared equipment register, approved scope, site access process, work reports and handover documentation. A single coordination point can reduce gaps between different technical providers.'] },
      { heading: 'Plan maintenance as part of the design', paragraphs: ['Consider how faults will be reported, who will assess them, how quotations are approved and how replacement parts are sourced. HYNOVA coordinates these steps as the customer-facing project partner for agreed property technology work.'] }
    ]
  }
];

interface ResourcesViewProps { onOpenArticle: (slug: string) => void; }

export const ResourcesView: React.FC<ResourcesViewProps> = ({ onOpenArticle }) => {
  useEffect(() => {
    document.title = 'Resources | HYNOVA Enterprises';
    let description = document.querySelector('meta[name="description"]');
    if (!description) { description = document.createElement('meta'); description.setAttribute('name', 'description'); document.head.appendChild(description); }
    description.setAttribute('content', 'Practical property technology guides from HYNOVA Enterprises covering CCTV, access control, intercoms, automated gates and security-system maintenance in Kenya.');
    let canonical = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!canonical) { canonical = document.createElement('link'); canonical.rel = 'canonical'; document.head.appendChild(canonical); }
    canonical.href = 'https://hynovaenterprises.com/resources/';
  }, []);
  return (
  <div className="bg-white">
    <section className="border-b border-[#EEECEC] bg-gradient-to-br from-white via-[#F0C9CB]/20 to-[#EEECEC]/50">
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 sm:py-20">
        <span className="inline-flex items-center gap-2 rounded-full bg-[#F0C9CB]/40 px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-[#BB0D15]"><BookOpen className="h-3.5 w-3.5" /> HYNOVA Knowledge Hub</span>
        <h1 className="mt-5 max-w-3xl text-4xl font-black tracking-tight text-[#1E1B1C] sm:text-5xl">Resources for better-managed properties.</h1>
        <p className="mt-5 max-w-2xl text-base leading-relaxed text-[#5C4D50] sm:text-lg">Practical guides for property owners, apartment managers and businesses maintaining CCTV, access control, intercoms, automated gates and other technical systems.</p>
      </div>
    </section>
    <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="mb-8 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div><p className="text-xs font-bold uppercase tracking-wider text-[#BB0D15]">Property technology guides</p><h2 className="mt-2 text-2xl font-extrabold text-[#1E1B1C]">Explore our latest resources</h2></div>
        <p className="max-w-md text-sm text-[#5C4D50]">Straightforward information to help you plan, maintain and improve your property's systems.</p>
      </div>
      <div className="mb-8 rounded-2xl border border-[#DB7D81]/40 bg-[#F0C9CB]/20 p-6 sm:flex sm:items-center sm:justify-between sm:gap-8 sm:p-8">
        <div className="max-w-2xl">
          <p className="text-xs font-extrabold uppercase tracking-wider text-[#BB0D15]">Property security support</p>
          <h2 className="mt-2 text-xl font-extrabold text-[#1E1B1C]">Need help with your apartment or property's security systems?</h2>
          <p className="mt-2 text-sm leading-relaxed text-[#5C4D50]">Explore HYNOVA's coordinated assessment, repair, upgrade and maintenance support for CCTV, access control, intercoms, electric fencing and automated gates.</p>
        </div>
        <a href="/apartment-security-system-maintenance-nairobi/#assess-property" className="mt-5 inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#BB0D15] px-5 py-3 text-sm font-extrabold text-white transition hover:bg-[#920A10] sm:mt-0">Assess My Property <ArrowRight className="h-4 w-4" /></a>
      </div>
      <div className="grid gap-5 md:grid-cols-2">
        {resourceArticles.map((article, index) => (
          <a key={article.slug} href={`/resources/${article.slug}/`} onClick={(event) => { event.preventDefault(); onOpenArticle(article.slug); }} className="group rounded-2xl border border-[#EEECEC] bg-white p-6 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-[#DB7D81]/60 hover:shadow-md">
            {article.image && <img src={article.image.src.replace('-1672.webp', '-640.webp')} width="640" height="360" alt={article.image.alt} loading="lazy" decoding="async" className="mb-5 aspect-video w-full rounded-xl object-cover" />}
            <div className="flex items-center justify-between gap-3"><span className="rounded-full bg-[#F0C9CB]/35 px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-[#BB0D15]">{article.category}</span><span className="text-xs font-bold text-[#817678]">GUIDE 0{index + 1}</span></div>
            <h3 className="mt-5 text-xl font-extrabold leading-snug text-[#1E1B1C] group-hover:text-[#BB0D15]">{article.title}</h3>
            <p className="mt-3 text-sm leading-relaxed text-[#5C4D50]">{article.description}</p>
            <span className="mt-6 inline-flex items-center gap-2 text-sm font-extrabold text-[#BB0D15]">Read guide <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" /></span>
          </a>
        ))}
      </div>
    </section>
  </div>
  );
};
