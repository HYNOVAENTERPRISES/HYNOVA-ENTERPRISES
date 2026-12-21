import React from 'react';
import { ArrowRight, HeartHandshake, Eye, ShieldCheck, Users, Wrench } from 'lucide-react';
import { AppView } from '../types';

interface AboutViewProps { onNavigate: (view: AppView) => void; }

export const AboutView: React.FC<AboutViewProps> = ({ onNavigate }) => {
  const values = [
    { title: 'Trust', description: 'We aim to make it easier to understand who is coordinating your work, what has been agreed and what happens next.', icon: HeartHandshake },
    { title: 'Transparency', description: 'Clear project scopes and quotations help customers make informed decisions before work begins.', icon: Eye },
    { title: 'Technical competence', description: 'We connect customers with technical professionals whose skills and experience can be considered for the work requested.', icon: ShieldCheck },
    { title: 'Fair opportunities for technicians', description: 'We seek to create a practical way for skilled technicians to access work opportunities and build professional relationships.', icon: Users },
    { title: 'Reliable service coordination', description: 'We help organise communication around the request, agreed scope and completion of the work.', icon: Wrench },
  ];
  return (
    <div className="bg-white py-12 sm:py-16">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <header className="mx-auto mb-14 max-w-3xl text-center"><span className="inline-flex rounded-full bg-[#F0C9CB]/40 px-3 py-1.5 text-xs font-bold text-[#C01E25]">ABOUT HYNOVA</span><h1 className="mt-4 text-3xl font-black tracking-tight text-[#1E1B1C] sm:text-5xl">Making Reliable Technical Services Easier to Access.</h1><p className="mt-5 text-base leading-relaxed text-[#5C4D50]">HYNOVA connects individuals, homeowners, property owners, businesses and diaspora clients with skilled technical professionals. We make it easier to explain a job, understand the proposed scope and coordinate the people needed to get the work done.</p></header>
        <section className="rounded-3xl border border-[#DB7D81]/35 bg-gradient-to-br from-white to-[#F0C9CB]/20 p-7 sm:p-10"><div className="mx-auto max-w-3xl text-center"><div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#C01E25] text-white"><HeartHandshake className="h-6 w-6" /></div><h2 className="mt-4 text-2xl font-extrabold text-[#1E1B1C]">A connection built around the work that matters.</h2><p className="mt-3 text-sm leading-relaxed text-[#5C4D50]">From a home security installation to technical needs at a commercial property, each request starts with understanding the customer's requirements. HYNOVA helps bring the customer and suitable technical professionals together around a clear scope and coordinated communication.</p></div></section>
        <section className="mt-12"><div className="mb-7 text-center"><h2 className="text-2xl font-extrabold text-[#1E1B1C]">What guides our work</h2><p className="mt-2 text-sm text-[#5C4D50]">The principles we want customers and technicians to experience.</p></div><div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{values.map((value) => { const Icon = value.icon; return <article key={value.title} className="rounded-2xl border border-[#EEECEC] bg-white p-6"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F0C9CB]/50 text-[#C01E25]"><Icon className="h-5 w-5" /></div><h3 className="mt-4 text-base font-extrabold text-[#1E1B1C]">{value.title}</h3><p className="mt-2 text-sm leading-relaxed text-[#5C4D50]">{value.description}</p></article>; })}</div></section>
        <div className="mt-12 rounded-3xl bg-[#EEECEC]/50 p-8 text-center"><h2 className="text-2xl font-extrabold text-[#1E1B1C]">Need help with a property project?</h2><p className="mt-2 text-sm text-[#5C4D50]">Tell us what you need and we will help you take the next step.</p><div className="mt-5 flex flex-col justify-center gap-3 sm:flex-row"><button onClick={() => onNavigate('ai-recommendation')} className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#C01E25] px-6 py-3.5 text-sm font-bold text-white hover:bg-[#a1181e]">Get a Quote <ArrowRight className="h-4 w-4" /></button><button onClick={() => onNavigate('technician-apply')} className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#DB7D81]/60 bg-white px-6 py-3.5 text-sm font-bold text-[#1E1B1C] hover:bg-[#F0C9CB]/20">Join the HYNOVA Network</button></div></div>
      </div>
    </div>
  );
};
