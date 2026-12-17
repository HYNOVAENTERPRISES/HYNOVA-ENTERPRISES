import React from 'react';
import { ArrowRight, Home, Building2, Globe2, ShieldCheck, Zap, Wifi, Lock, Wrench, ClipboardCheck } from 'lucide-react';
import { AppView } from '../types';

interface SolutionsViewProps { onNavigate: (view: AppView) => void; onSelectSolutionForAI: (solutionName: string) => void; }

export const SolutionsView: React.FC<SolutionsViewProps> = ({ onNavigate, onSelectSolutionForAI }) => {
  const requestQuote = (service: string) => { onSelectSolutionForAI(service); onNavigate('ai-recommendation'); };
  const groups = [
    { title: 'HYNOVA HOME', description: 'Technical solutions for homes, land and private properties.', icon: Home, services: [{ name: 'CCTV and security installations', icon: ShieldCheck }, { name: 'Electrical services', icon: Zap }, { name: 'Smart home solutions', icon: Home }, { name: 'Networking', icon: Wifi }, { name: 'Access control', icon: Lock }, { name: 'Property maintenance', icon: Wrench }, { name: 'Technical inspections', icon: ClipboardCheck }] },
    { title: 'HYNOVA BUSINESS', description: 'Technical solutions for offices, commercial properties and organisations.', icon: Building2, services: [{ name: 'Commercial CCTV', icon: ShieldCheck }, { name: 'Security infrastructure', icon: Lock }, { name: 'Electrical installations', icon: Zap }, { name: 'Networking', icon: Wifi }, { name: 'Access control', icon: Lock }, { name: 'Commercial property maintenance', icon: Wrench }, { name: 'Technical inspections', icon: ClipboardCheck }] },
  ];
  return (
    <div className="bg-white py-12 sm:py-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <header className="mx-auto mb-12 max-w-3xl text-center">
          <span className="inline-flex rounded-full bg-[#F0C9CB]/40 px-3 py-1.5 text-xs font-bold text-[#C01E25]">HYNOVA SOLUTIONS</span>
          <h1 className="mt-4 text-3xl font-black tracking-tight text-[#1E1B1C] sm:text-5xl">Technical Solutions for Every Property.</h1>
          <p className="mt-4 text-sm leading-relaxed text-[#5C4D50] sm:text-base">Practical technical services for homes, land, workplaces and commercial properties. Tell us what you need and we will help clarify the scope.</p>
        </header>
        <div className="grid gap-6 lg:grid-cols-2">
          {groups.map((group) => { const GroupIcon = group.icon; return <section key={group.title} className="rounded-3xl border border-[#DB7D81]/35 bg-gradient-to-br from-white to-[#F0C9CB]/15 p-6 sm:p-8"><div className="flex items-center gap-3"><div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#C01E25] text-white"><GroupIcon className="h-6 w-6" /></div><div><h2 className="text-xl font-black text-[#1E1B1C]">{group.title}</h2><p className="mt-1 text-sm text-[#5C4D50]">{group.description}</p></div></div><div className="mt-6 grid gap-3 sm:grid-cols-2">{group.services.map((service) => { const Icon = service.icon; return <div key={service.name} className="flex items-center gap-2 rounded-xl border border-[#EEECEC] bg-white p-3 text-sm font-semibold text-[#332d2e]"><Icon className="h-4 w-4 shrink-0 text-[#C01E25]" />{service.name}</div>; })}</div><button onClick={() => requestQuote(group.title)} className="mt-7 inline-flex items-center gap-2 rounded-xl bg-[#C01E25] px-5 py-3 text-sm font-bold text-white hover:bg-[#a1181e]">{group.title === 'HYNOVA HOME' ? 'Get a Quote for Home Services' : 'Get Technical Support for Your Business'} <ArrowRight className="h-4 w-4" /></button></section>; })}
        </div>
        <section className="mt-12 rounded-3xl border border-[#DB7D81]/40 bg-[#EEECEC]/40 p-7 sm:p-10">
          <div className="mx-auto max-w-3xl text-center"><div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#C01E25] text-white"><Globe2 className="h-6 w-6" /></div><h2 className="mt-4 text-2xl font-extrabold text-[#1E1B1C] sm:text-3xl">Manage Your Property from Anywhere.</h2><p className="mt-4 text-sm leading-relaxed text-[#5C4D50] sm:text-base">If you live outside Kenya or manage a property from another town, arranging technical work can be difficult. HYNOVA helps diaspora property owners coordinate requests through vetted professionals, clear quotations, progress updates and completion verification. You can explain the work needed, review the proposed scope and stay informed as the work progresses.</p><button onClick={() => requestQuote('Diaspora property support')} className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#C01E25] px-6 py-3.5 text-sm font-bold text-white hover:bg-[#a1181e]">Request a Quote <ArrowRight className="h-4 w-4" /></button></div>
        </section>
      </div>
    </div>
  );
};
