import React from 'react';
import { ArrowRight, ShieldCheck, Network, Globe2, Camera, Sun, LockKeyhole, Workflow, Handshake } from 'lucide-react';
import { AppView } from '../types';

interface OurStoryViewProps { onNavigate: (view: AppView) => void; }

const serviceCards = [
  { title: 'Security & surveillance', description: 'CCTV systems and property security technology planned around the site and its real requirements.', icon: Camera, action: 'security-maintenance' as AppView },
  { title: 'Access & entry systems', description: 'Access control, intercoms, electric fencing and automated gate project coordination.', icon: LockKeyhole, action: 'solutions' as AppView },
  { title: 'Networking & connectivity', description: 'Network infrastructure and connectivity for homes, apartments and business properties.', icon: Network, action: 'solutions' as AppView },
  { title: 'Solar & smart property technology', description: 'Solar, energy and smart-home solutions selected to suit the property and intended use.', icon: Sun, action: 'solutions' as AppView },
];

const promises = [
  { title: 'One accountable partner', body: 'You deal with HYNOVA for the requirement, quotation and coordination of the approved project. You do not have to manage every supplier and specialist independently.', icon: Handshake },
  { title: 'Technology with purpose', body: 'We help define the actual property need before equipment is sourced and specialist work is coordinated. The proposed solution should fit the property, not the other way around.', icon: ShieldCheck },
  { title: 'Confidence across distance', body: 'Property owners living abroad can discuss requirements, review a quotation and stay connected to the agreed delivery process in Kenya.', icon: Globe2 },
];

export const OurStoryView: React.FC<OurStoryViewProps> = ({ onNavigate }) => (
  <div className="bg-white text-[#2D2D2D]">
    <section className="relative isolate overflow-hidden bg-[#1D1D1D] text-white">
      <div className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_78%_22%,rgba(187,13,21,.38),transparent_42%),linear-gradient(120deg,#1D1D1D_0%,#2D2D2D_62%,#42090C_100%)]" />
      <div className="mx-auto grid max-w-7xl items-center gap-12 px-5 py-20 sm:px-8 sm:py-28 lg:grid-cols-[1.15fr_.85fr] lg:px-10">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-[.24em] text-[#F1CFD0]">HYNOVA ENTERPRISES · KENYA</p>
          <h1 className="mt-5 max-w-3xl text-4xl font-black leading-[1.08] tracking-tight sm:text-6xl">Your property. <span className="text-[#F1CFD0]">Our responsibility.</span> Your peace of mind.</h1>
          <p className="mt-7 max-w-2xl text-lg leading-relaxed text-white/80">Distance should never mean disconnection. We make property technology and technical projects in Kenya easier to access, coordinate and trust — whether you are around the corner or thousands of kilometres away.</p>
          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            <button onClick={() => onNavigate('ai-recommendation')} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#BB0D15] px-6 py-3.5 text-sm font-extrabold text-white shadow-lg shadow-black/20 hover:bg-[#920A10]">Request a Quote <ArrowRight className="h-4 w-4" /></button>
            <button onClick={() => onNavigate('solutions')} className="inline-flex min-h-12 items-center justify-center rounded-xl border border-white/30 px-6 py-3.5 text-sm font-bold text-white hover:bg-white/10">Explore Services</button>
          </div>
        </div>
        <div className="rounded-3xl border border-white/15 bg-white/[.06] p-7 shadow-2xl backdrop-blur-sm sm:p-9">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#BB0D15]"><Workflow className="h-7 w-7" /></div>
          <p className="mt-7 text-xs font-bold uppercase tracking-[.2em] text-[#F1CFD0]">One coordinated experience</p>
          <div className="mt-5 space-y-4">{['Understand your property requirements','Prepare a clear quotation','Source approved equipment','Coordinate vetted specialist contractors','Deliver the agreed project'].map((step, index) => <div key={step} className="flex items-start gap-3"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs font-bold text-[#F1CFD0]">0{index + 1}</span><p className="pt-1 text-sm font-medium text-white/90">{step}</p></div>)}</div>
        </div>
      </div>
    </section>

    <section className="mx-auto max-w-7xl px-5 py-16 sm:px-8 lg:px-10 lg:py-20">
      <div className="grid gap-10 lg:grid-cols-[.8fr_1.2fr]">
        <div><p className="text-xs font-extrabold uppercase tracking-[.2em] text-[#BB0D15]">The challenge</p><h2 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">Getting property work done should not become another full-time job.</h2></div>
        <div className="space-y-5 text-base leading-relaxed text-[#5C4D50]"><p>Finding reliable specialists is only one part of the challenge. Customers may also need to compare equipment, coordinate site access, align different trades, approve costs and follow up until the agreed work is complete.</p><p>For a property owner living overseas, those tasks can be harder to manage. The real need is not simply another technician’s phone number. It is a dependable coordination process and a clear point of accountability.</p></div>
      </div>
    </section>

    <section className="bg-[#F8F6F6] py-16 sm:py-20">
      <div className="mx-auto max-w-7xl px-5 sm:px-8 lg:px-10">
        <div className="max-w-3xl"><p className="text-xs font-extrabold uppercase tracking-[.2em] text-[#BB0D15]">Our story & philosophy</p><h2 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">A better way to access and coordinate property technology.</h2><p className="mt-5 text-base leading-relaxed text-[#5C4D50]">HYNOVA Enterprises is built around a simple idea: make property technology and installation services easier to access, easier to manage and easier to trust. We bring customers, suitable technology, equipment sourcing and vetted specialist contractors together around a clearly agreed scope.</p></div>
        <div className="mt-10 grid gap-5 md:grid-cols-3">{promises.map(({title,body,icon:Icon}) => <article key={title} className="rounded-2xl border border-[#E9E3E3] bg-white p-7"><div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#F1CFD0]/60 text-[#BB0D15]"><Icon className="h-5 w-5" /></div><h3 className="mt-5 text-lg font-extrabold">{title}</h3><p className="mt-3 text-sm leading-relaxed text-[#5C4D50]">{body}</p></article>)}</div>
      </div>
    </section>

    <section className="mx-auto max-w-7xl px-5 py-16 sm:px-8 lg:px-10 lg:py-20">
      <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end"><div className="max-w-2xl"><p className="text-xs font-extrabold uppercase tracking-[.2em] text-[#BB0D15]">Our solutions</p><h2 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">Technology that serves the property.</h2><p className="mt-4 text-sm leading-relaxed text-[#5C4D50]">Explore the areas where HYNOVA coordinates equipment sourcing and specialist project delivery.</p></div><button onClick={() => onNavigate('solutions')} className="inline-flex min-h-11 items-center gap-2 self-start text-sm font-extrabold text-[#BB0D15] hover:text-[#920A10]">View all solutions <ArrowRight className="h-4 w-4" /></button></div>
      <div className="mt-9 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">{serviceCards.map(({title,description,icon:Icon,action}) => <button key={title} onClick={() => onNavigate(action)} className="group rounded-2xl border border-[#EAE5E5] bg-white p-6 text-left transition hover:-translate-y-1 hover:border-[#DB7D81] hover:shadow-lg"><div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#F1CFD0]/60 text-[#BB0D15]"><Icon className="h-5 w-5" /></div><h3 className="mt-5 text-base font-extrabold">{title}</h3><p className="mt-2 text-sm leading-relaxed text-[#5C4D50]">{description}</p><span className="mt-5 inline-flex items-center gap-1 text-xs font-bold text-[#BB0D15]">Explore <ArrowRight className="h-3.5 w-3.5" /></span></button>)}</div>
      <div className="mt-8 rounded-2xl bg-[#F8F6F6] p-6 sm:p-8"><h3 className="text-xl font-extrabold">For property owners in Kenya and abroad</h3><p className="mt-3 max-w-3xl text-sm leading-relaxed text-[#5C4D50]">Whether you manage your home locally, oversee an apartment building or own property in Kenya while living in the United Kingdom, Canada, the United States or Australia, HYNOVA provides a local coordination point for the work you approve.</p><button onClick={() => onNavigate('security-maintenance')} className="mt-5 text-sm font-extrabold text-[#BB0D15] hover:underline">Explore property security maintenance <ArrowRight className="ml-1 inline h-4 w-4" /></button></div>
    </section>

    <section className="bg-[#2D2D2D] px-5 py-16 text-center text-white sm:px-8 sm:py-20">
      <div className="mx-auto max-w-3xl"><p className="text-xs font-extrabold uppercase tracking-[.2em] text-[#F1CFD0]">LIMITLESS ACCESS</p><h2 className="mt-4 text-3xl font-black sm:text-4xl">Your property deserves more than a contact number.</h2><p className="mt-5 text-base leading-relaxed text-white/75">It deserves a clear process, coordinated specialists and a partner that takes responsibility for delivering the agreed project.</p><div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row"><button onClick={() => onNavigate('ai-recommendation')} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#BB0D15] px-6 py-3.5 text-sm font-extrabold text-white hover:bg-[#920A10]">Request a Quote <ArrowRight className="h-4 w-4" /></button><button onClick={() => onNavigate('contact')} className="inline-flex min-h-12 items-center justify-center rounded-xl border border-white/30 px-6 py-3.5 text-sm font-bold text-white hover:bg-white/10">Contact HYNOVA</button></div></div>
    </section>
  </div>
);
