import React from 'react';
import { ArrowRight, ClipboardList, FileText, CheckCircle2, Wrench } from 'lucide-react';
import { AppView } from '../types';

interface HowItWorksViewProps { onNavigate: (view: AppView) => void; onOpenAI?: () => void; onSelectPrompt?: (prompt: string) => void; }

export const HowItWorksView: React.FC<HowItWorksViewProps> = ({ onNavigate }) => {
  const steps = [
    { title: 'Tell Us What You Need.', description: 'Submit your service request and explain your requirements.', icon: ClipboardList },
    { title: 'Receive Your Quote.', description: 'We assess your requirements and provide a quotation based on the project scope.', icon: FileText },
    { title: 'Confirm Your Booking.', description: 'Approve your quotation and complete the required deposit.', icon: CheckCircle2 },
    { title: 'Get It Done.', description: 'We coordinate the service and provide completion confirmation.', icon: Wrench },
  ];
  return (
    <div className="min-h-[70vh] bg-white py-12 sm:py-16">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <header className="mx-auto mb-12 max-w-3xl text-center"><span className="rounded-full bg-[#F0C9CB]/40 px-3 py-1.5 text-xs font-bold text-[#C01E25]">HOW IT WORKS</span><h1 className="mt-4 text-3xl font-black tracking-tight text-[#1E1B1C] sm:text-5xl">A clear path from request to completion.</h1><p className="mt-4 text-sm leading-relaxed text-[#5C4D50] sm:text-base">Four simple steps help you understand what happens after you contact HYNOVA.</p></header>
        <div className="grid gap-5 sm:grid-cols-2">
          {steps.map((step, index) => { const Icon = step.icon; return <section key={step.title} className="rounded-2xl border border-[#EEECEC] bg-gradient-to-br from-white to-[#F0C9CB]/15 p-6 sm:p-8"><span className="text-sm font-black text-[#C01E25]">0{index + 1}</span><div className="my-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F0C9CB]/50 text-[#C01E25]"><Icon className="h-6 w-6" /></div><h2 className="text-xl font-extrabold text-[#1E1B1C]">{step.title}</h2><p className="mt-2 text-sm leading-relaxed text-[#5C4D50]">{step.description}</p></section>; })}
        </div>
        <div className="mt-12 rounded-3xl border border-[#DB7D81]/40 bg-[#EEECEC]/40 p-8 text-center"><h2 className="text-2xl font-extrabold text-[#1E1B1C]">Ready to get started?</h2><p className="mx-auto mt-2 max-w-xl text-sm text-[#5C4D50]">Tell us about the work you need and the property where it will take place.</p><button onClick={() => onNavigate('ai-recommendation')} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#C01E25] px-6 py-3.5 text-sm font-bold text-white hover:bg-[#a1181e]">Request a Quote <ArrowRight className="h-4 w-4" /></button></div>
      </div>
    </div>
  );
};
