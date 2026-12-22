import React, { useEffect } from 'react';
import { PropertyAssessmentForm } from './PropertyAssessmentForm';
import { ArrowRight, Camera, DoorOpen, Fence, Wrench, ClipboardCheck, Building2, CheckCircle2, ChevronRight } from 'lucide-react';
import { AppView } from '../types';

interface Props { onNavigate: (view: AppView) => void; }

const services = [
  { title: 'CCTV inspection and repair', text: 'Investigate offline cameras, poor images, recording gaps, storage issues, cabling and remote-viewing faults.', icon: Camera },
  { title: 'Access control and intercoms', text: 'Assess entry readers, locks, visitor communication, door release and compatibility with existing equipment.', icon: DoorOpen },
  { title: 'Electric fence and gate systems', text: 'Coordinate assessment of perimeter faults, energizers, gate motors, controls and related electrical issues.', icon: Fence },
  { title: 'System upgrades', text: 'Plan equipment replacement, expansion, integration and improvements to existing installations.', icon: Building2 },
  { title: 'Planned maintenance', text: 'Discuss periodic checks, fault reporting, maintenance scope and service arrangements for managed properties.', icon: ClipboardCheck },
  { title: 'Technical coordination', text: 'Bring equipment sourcing and vetted specialist contractors together under an agreed project scope.', icon: Wrench },
];

export const ApartmentSecurityMaintenanceView: React.FC<Props> = ({ onNavigate }) => {
  useEffect(() => {
    document.title = 'Apartment Security System Maintenance in Nairobi | HYNOVA Enterprises';
    let description = document.querySelector('meta[name="description"]');
    if (!description) { description = document.createElement('meta'); description.setAttribute('name', 'description'); document.head.appendChild(description); }
    description.setAttribute('content', 'Coordinated CCTV, access control, intercom, electric fence and gate-system assessment, repair and maintenance for apartments and commercial properties in Nairobi, Kiambu and Kajiado.');
    let canonical = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!canonical) { canonical = document.createElement('link'); canonical.rel = 'canonical'; document.head.appendChild(canonical); }
    canonical.href = 'https://hynovaenterprises.com/apartment-security-system-maintenance-nairobi/';
  }, []);
  return (
  <div className="bg-white">
    <section className="relative overflow-hidden border-b border-[#EEECEC] bg-gradient-to-br from-white via-[#F0C9CB]/25 to-[#EEECEC]/70">
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-24 lg:px-8">
        <span className="inline-flex rounded-full bg-[#F0C9CB]/50 px-3 py-1.5 text-xs font-bold text-[#BB0D15]">HYNOVA ENTERPRISES • LIMITLESS ACCESS</span>
        <p className="mt-6 text-xs font-extrabold uppercase tracking-[0.16em] text-[#BB0D15]">Apartments · Residential estates · Commercial properties</p>
        <h1 className="mt-4 max-w-4xl text-4xl font-black leading-tight tracking-tight text-[#1E1B1C] sm:text-5xl lg:text-6xl">Apartment Security System Maintenance in Nairobi</h1>
        <p className="mt-6 max-w-3xl text-base leading-relaxed text-[#5C4D50] sm:text-lg">Keep your property's CCTV, access control, intercoms, electric fencing and automated gates working as intended. HYNOVA coordinates technical assessment, repairs, upgrades and planned maintenance across Nairobi and surrounding areas.</p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <a href="#assess-property" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#BB0D15] px-6 py-3 text-sm font-extrabold text-white transition hover:bg-[#920A10]">Assess My Property <ArrowRight className="h-4 w-4" /></a>
          <button onClick={() => onNavigate('resources')} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[#DB7D81]/60 bg-white px-6 py-3 text-sm font-bold text-[#1E1B1C] transition hover:bg-[#F0C9CB]/30">Read property guides</button>
        </div>
      </div>
    </section>
    <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
      <div className="max-w-3xl"><p className="text-xs font-bold uppercase tracking-wider text-[#BB0D15]">One coordinated partner</p><h2 className="mt-2 text-2xl font-extrabold text-[#1E1B1C] sm:text-3xl">Support for the systems already protecting and connecting your property</h2><p className="mt-4 text-sm leading-relaxed text-[#5C4D50] sm:text-base">When building systems were installed at different times or by different providers, identifying faults, sourcing compatible equipment and coordinating repairs can become difficult. HYNOVA helps property owners and managers organise the work through one customer-facing project partner.</p></div>
      <div className="mt-9 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {services.map((service) => { const Icon = service.icon; return <div key={service.title} className="rounded-2xl border border-[#EEECEC] bg-white p-6 shadow-sm"><div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-[#F0C9CB]/45 text-[#BB0D15]"><Icon className="h-5 w-5" /></div><h3 className="text-base font-extrabold text-[#1E1B1C]">{service.title}</h3><p className="mt-2 text-sm leading-relaxed text-[#5C4D50]">{service.text}</p></div>; })}
      </div>
    </section>
    <section className="bg-[#EEECEC]/45">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-2 lg:px-8">
        <div><p className="text-xs font-bold uppercase tracking-wider text-[#BB0D15]">Who we support</p><h2 className="mt-2 text-2xl font-extrabold text-[#1E1B1C]">Built around property managers' operating needs</h2><ul className="mt-5 space-y-3">{['Apartment blocks and residential developments','Gated communities and managed estates','Commercial buildings and office premises','Schools and institutional properties','Landlords managing multiple properties'].map((item) => <li key={item} className="flex items-start gap-2 text-sm text-[#5C4D50]"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#BB0D15]" />{item}</li>)}</ul><p className="mt-5 text-sm leading-relaxed text-[#5C4D50]">Every property has different equipment, access rules, budgets and operating requirements. We confirm the service scope after understanding the site and existing systems.</p></div>
        <div><p className="text-xs font-bold uppercase tracking-wider text-[#BB0D15]">Our process</p><h2 className="mt-2 text-2xl font-extrabold text-[#1E1B1C]">From assessment to coordinated delivery</h2><ol className="mt-5 space-y-4">{['Share the property location, installed systems and issue.','Arrange an assessment where required.','Receive a clear quotation and scope for approval.','After approval and payment under agreed terms, HYNOVA sources equipment and coordinates vetted specialist contractors.','HYNOVA manages the agreed delivery and handover, then discusses follow-up support.'].map((item, index) => <li key={item} className="flex gap-3"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#BB0D15] text-xs font-extrabold text-white">0{index + 1}</span><span className="pt-0.5 text-sm leading-relaxed text-[#5C4D50]">{item}</span></li>)}</ol></div>
      </div>
    </section>
    <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
      <div className="grid gap-10 lg:grid-cols-2">
        <div><p className="text-xs font-bold uppercase tracking-wider text-[#BB0D15]">Service areas</p><h2 className="mt-2 text-2xl font-extrabold text-[#1E1B1C]">Nairobi and surrounding counties</h2><p className="mt-4 text-sm leading-relaxed text-[#5C4D50]">Nairobi County, Kiambu County and Kajiado County are priority areas for this campaign. Enquiries from specific neighbourhoods and other locations are assessed according to project scope, contractor availability and logistics. Contact HYNOVA to confirm coverage for your property.</p></div>
        <div className="rounded-2xl border border-[#DB7D81]/40 bg-[#F0C9CB]/20 p-6 sm:p-8"><h2 className="text-xl font-extrabold text-[#1E1B1C]">Need help with a building's security systems?</h2><p className="mt-2 text-sm leading-relaxed text-[#5C4D50]">Tell us what is installed, what is not working and where the property is located.</p><a href="#assess-property" className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#BB0D15] px-5 py-3 text-sm font-extrabold text-white transition hover:bg-[#920A10]">Assess My Property <ArrowRight className="h-4 w-4" /></a></div>
      </div>
    </section>
    <section className="bg-[#EEECEC]/45">
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <p className="text-xs font-extrabold uppercase tracking-wider text-[#BB0D15]">Property security FAQs</p>
        <h2 className="mt-2 text-2xl font-extrabold text-[#1E1B1C] sm:text-3xl">Common questions about apartment security maintenance</h2>
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          {[
            { q: 'Which security systems can HYNOVA help assess?', a: 'We coordinate assessment and project support for CCTV, access control, intercoms, electric fencing, automated gates and related property systems.' },
            { q: 'Can HYNOVA maintain systems installed by another provider?', a: 'Existing equipment can be reviewed as part of an assessment. The proposed scope depends on its condition, compatibility, documentation and site requirements.' },
            { q: 'What happens after I submit a property assessment request?', a: 'HYNOVA reviews the information provided and follows up to clarify requirements and agree on the appropriate next step. A quotation is prepared for review where applicable.' },
            { q: 'Can several security systems be assessed together?', a: 'Yes. A property assessment can help identify connected issues across CCTV, access control, intercoms and perimeter systems so that the scope can be coordinated.' }
          ].map((faq) => <details key={faq.q} className="rounded-xl border border-[#EEECEC] bg-white p-5 group"><summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-bold text-[#1E1B1C]">{faq.q}<ChevronRight className="h-4 w-4 shrink-0 text-[#BB0D15] transition group-open:rotate-90" /></summary><p className="mt-3 text-sm leading-7 text-[#5C4D50]">{faq.a}</p></details>)}
        </div>
        <div className="mt-7 flex flex-wrap gap-x-6 gap-y-3 text-sm font-bold">
          <a className="text-[#BB0D15] hover:underline" href="/resources/apartment-cctv-maintenance-kenya/">Read the apartment CCTV maintenance checklist <ArrowRight className="inline h-4 w-4" /></a>
          <a className="text-[#BB0D15] hover:underline" href="/resources/apartment-security-maintenance-plan/">See what a maintenance plan should include <ArrowRight className="inline h-4 w-4" /></a>
          <a className="text-[#BB0D15] hover:underline" href="/resources/automatic-gate-intercom-maintenance/">Read the gate and intercom guide <ArrowRight className="inline h-4 w-4" /></a>
          <a className="text-[#BB0D15] hover:underline" href="/resources/property-security-systems-coordination/">Explore coordinated security systems <ArrowRight className="inline h-4 w-4" /></a>
        </div>
      </div>
    </section>
    <PropertyAssessmentForm />
  </div>
  );
};
