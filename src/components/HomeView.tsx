import React from 'react';
import { ArrowRight, CheckCircle2, Home, Building2, ClipboardList, FileText, Wrench } from 'lucide-react';
import { AppView } from '../types';

interface HomeViewProps { onNavigate: (view: AppView) => void; }

export const HomeView: React.FC<HomeViewProps> = ({ onNavigate }) => {
  const benefits = ['Professional installation', 'Clear quotation process', 'Installation and maintenance'];
  const steps = [
    { title: 'Tell us what you need', description: 'Share your service request, property details and priorities.', icon: ClipboardList },
    { title: 'Review your quotation', description: 'We assess the scope and prepare a quotation for your approval.', icon: FileText },
    { title: 'We coordinate the work', description: 'Once confirmed, we coordinate the service and completion update.', icon: Wrench },
  ];
  return (
    <div className="bg-[#FFFFFF]">
      <section className="relative overflow-hidden bg-gradient-to-br from-[#FFFFFF] via-[#F0C9CB]/25 to-[#EEECEC]/70">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-16 sm:px-6 sm:py-24 lg:grid-cols-2 lg:px-8">
          <div>
            <span className="inline-flex rounded-full bg-[#F0C9CB]/50 px-3 py-1.5 text-xs font-bold text-[#BB0D15]">HYNOVA ENTERPRISES • LIMITLESS ACCESS</span>
            <h1 className="mt-5 max-w-2xl text-4xl font-black leading-tight tracking-tight text-[#1E1B1C] sm:text-5xl lg:text-6xl">Your Property. Trusted Technicians. One Reliable Connection.</h1>
            <p className="mt-6 max-w-xl text-base leading-relaxed text-[#5C4D50] sm:text-lg">From CCTV and access control to networking, solar and automation, HYNOVA designs, installs and maintains technology systems for homes and businesses.</p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <button onClick={() => onNavigate('ai-recommendation')} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#BB0D15] px-6 py-3 text-sm font-extrabold text-white transition hover:bg-[#920A10]">GET A QUOTE <ArrowRight className="h-4 w-4" /></button>
              <button onClick={() => onNavigate('solutions')} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[#DB7D81]/60 bg-white px-6 py-3 text-sm font-bold text-[#1E1B1C] transition hover:bg-[#F0C9CB]/30">EXPLORE OUR SERVICES</button>
            </div>
            <div className="mt-9 flex flex-wrap gap-x-6 gap-y-3">
              {benefits.map((benefit) => <span key={benefit} className="inline-flex items-center gap-2 text-sm font-semibold text-[#332d2e]"><CheckCircle2 className="h-4 w-4 text-[#BB0D15]" />{benefit}</span>)}
            </div>
          </div>
          <div className="rounded-3xl border border-[#DB7D81]/40 bg-white p-6 shadow-sm sm:p-8">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-2xl bg-[#F0C9CB]/30 p-5">
                <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-[#BB0D15] text-white"><Home className="h-5 w-5" /></div>
                <h2 className="text-lg font-extrabold text-[#1E1B1C]">HYNOVA HOME</h2>
                <p className="mt-2 text-sm leading-relaxed text-[#5C4D50]">Security and technology systems for homes, apartments and private properties.</p>
              </div>
              <div className="rounded-2xl bg-[#EEECEC]/70 p-5">
                <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-[#1E1B1C] text-white"><Building2 className="h-5 w-5" /></div>
                <h2 className="text-lg font-extrabold text-[#1E1B1C]">HYNOVA BUSINESS</h2>
                <p className="mt-2 text-sm leading-relaxed text-[#5C4D50]">Security, connectivity and automation systems for offices and commercial properties.</p>
              </div>
            </div>
            <p className="mt-5 text-xs leading-relaxed text-[#817678]">Tell us about your property and requirements. Our team will help clarify the scope and next steps.</p>
          </div>
        </div>
      </section>
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="mx-auto mb-9 max-w-2xl text-center">
          <span className="text-xs font-bold uppercase tracking-wider text-[#BB0D15]">A straightforward process</span>
          <h2 className="mt-2 text-2xl font-extrabold text-[#1E1B1C] sm:text-3xl">From request to completed work</h2>
        </div>
        <div className="grid gap-5 md:grid-cols-3">
          {steps.map((step, index) => { const Icon = step.icon; return <div key={step.title} className="rounded-2xl border border-[#EEECEC] bg-white p-6"><span className="text-xs font-black text-[#BB0D15]">0{index + 1}</span><div className="my-3 flex h-10 w-10 items-center justify-center rounded-xl bg-[#F0C9CB]/50 text-[#BB0D15]"><Icon className="h-5 w-5" /></div><h3 className="text-base font-extrabold text-[#1E1B1C]">{step.title}</h3><p className="mt-2 text-sm leading-relaxed text-[#5C4D50]">{step.description}</p></div>; })}
        </div>
        <div className="mt-10 text-center"><button onClick={() => onNavigate('ai-recommendation')} className="inline-flex items-center gap-2 rounded-xl bg-[#BB0D15] px-6 py-3.5 text-sm font-extrabold text-white hover:bg-[#920A10]">REQUEST A QUOTE <ArrowRight className="h-4 w-4" /></button></div>
      </section>
    </div>
  );
};
