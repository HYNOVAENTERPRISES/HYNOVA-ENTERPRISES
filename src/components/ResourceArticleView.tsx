import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, ChevronRight } from 'lucide-react';
import { AppView } from '../types';
import { resourceArticles } from './ResourcesView';

interface ResourceArticleViewProps {
  slug: string;
  onNavigate: (view: AppView) => void;
  onOpenArticle: (slug: string) => void;
}

const campaignUrl = '/apartment-security-system-maintenance-nairobi/#assess-property';
const faqsByArticle: Record<string, { question: string; answer: string }[]> = {
  'apartment-cctv-maintenance-kenya': [
    { question: 'How often should apartment CCTV systems be checked?', answer: 'The right inspection frequency depends on system criticality, environment, usage, manufacturer guidance and previous faults. Property managers should establish a documented schedule and review it when recurring issues appear.' },
    { question: 'Why can a CCTV camera show a live image but have no recording?', answer: 'Live viewing and recording are separate functions. Recording schedules, storage health, recorder configuration, power and network connections should be checked rather than assuming that a visible camera is recording.' },
    { question: 'When should an apartment CCTV system receive a technical assessment?', answer: 'Recurring offline cameras, missing recordings, poor night images, recorder faults or repeated network interruptions are reasons to arrange a technical assessment.' }
  ],
  'apartment-security-maintenance-plan': [
    { question: 'What should an apartment security maintenance plan cover?', answer: 'It should identify the systems included, inspection scope and frequency, fault reporting and escalation, quotation approvals, service records and responsibilities for follow-up.' },
    { question: 'Should repairs be included in routine maintenance?', answer: 'Routine inspections and corrective repairs should be clearly distinguished. Replacement parts or additional work should be scoped and approved through the agreed quotation process before proceeding.' },
    { question: 'Can one maintenance plan cover CCTV, gates and access control?', answer: 'Yes. A coordinated plan can cover multiple systems, provided each system has a defined inspection scope, responsible contacts and clear reporting and approval arrangements.' }
  ],
  'automatic-gate-intercom-maintenance': [
    { question: 'What should be checked when an automatic gate stops working reliably?', answer: 'The gate mechanism, motor, control board, power supply, safety devices, access controls and operating environment may all need assessment. Safety-related checks should be handled by an appropriately qualified specialist.' },
    { question: 'Why might an intercom work while the gate release does not?', answer: 'Communication and release functions may depend on different wiring, relays, power supplies or control components. The full connected entrance system should be checked.' },
    { question: 'Should a gate motor be replaced before checking compatibility?', answer: 'No. The existing gate, motor capacity, control equipment, safety devices and operating conditions should be assessed before selecting replacement equipment.' }
  ],
  'property-security-systems-coordination': [
    { question: 'Can CCTV, access control and intercom systems work together?', answer: 'They can be coordinated or integrated where the equipment, network, power and protocols are compatible. Compatibility should be confirmed and tested rather than assumed.' },
    { question: 'Who should manage maintenance across several security contractors?', answer: 'The property owner or manager should define a clear coordination and approval process, keep a shared equipment register and retain work reports. HYNOVA can act as the customer-facing project partner for an agreed coordinated scope.' },
    { question: 'What should be considered before upgrading an existing property security system?', answer: 'Review the property requirements, existing equipment, coverage, network and power capacity, privacy obligations, compatibility, budget and maintenance arrangements before approving an upgrade.' }
  ]
};

const relatedByArticle: Record<string, string[]> = {
  'apartment-cctv-maintenance-kenya': ['apartment-security-maintenance-plan', 'property-security-systems-coordination'],
  'apartment-security-maintenance-plan': ['apartment-cctv-maintenance-kenya', 'automatic-gate-intercom-maintenance'],
  'automatic-gate-intercom-maintenance': ['apartment-security-maintenance-plan', 'property-security-systems-coordination'],
  'property-security-systems-coordination': ['apartment-cctv-maintenance-kenya', 'automatic-gate-intercom-maintenance']
};

type PublishedArticle = { slug:string; title:string; description:string; category:string; intro:string; sections:{heading:string;paragraphs:string[];bullets?:string[]}[]; hero_image?:string|null; hero_alt?:string|null; seo_title?:string; seo_description?:string };
export const ResourceArticleView: React.FC<ResourceArticleViewProps> = ({ slug, onNavigate, onOpenArticle }) => {
  const [publishedArticle,setPublishedArticle] = useState<PublishedArticle|null>(null);
  useEffect(() => {
    let active = true;
    fetch('/api/content/articles').then(r=>r.json()).then((data:{success?:boolean;articles?:Array<Record<string,unknown>>})=>{
      const row = data.articles?.find(item=>item.slug===slug);
      if(!active||!row)return;
      let sections:PublishedArticle['sections']=[];
      try { const parsed=JSON.parse(String(row.content_json||'[]')); if(Array.isArray(parsed)) sections=parsed.map((v:any)=>({heading:String(v.heading||''),paragraphs:Array.isArray(v.paragraphs)?v.paragraphs.map(String):[],bullets:Array.isArray(v.bullets)?v.bullets.map(String):[]})); } catch {}
      setPublishedArticle({slug:String(row.slug),title:String(row.title),description:String(row.description),category:String(row.category),intro:String(row.intro),sections,hero_image:typeof row.hero_image==='string'?row.hero_image:null,hero_alt:typeof row.hero_alt==='string'?row.hero_alt:null,seo_title:String(row.seo_title||''),seo_description:String(row.seo_description||'')});
    }).catch(()=>{});
    return ()=>{active=false;};
  },[slug]);
  const fallback = resourceArticles.find((item) => item.slug === slug) || resourceArticles[0];
  const article = publishedArticle || fallback;
  const faqs = faqsByArticle[article.slug] || [];
  const relatedArticles = (relatedByArticle[article.slug] || []).map((relatedSlug) => resourceArticles.find((item) => item.slug === relatedSlug)).filter(Boolean);

  useEffect(() => {
    document.title = `${('seo_title' in article && article.seo_title) || article.title} | HYNOVA Enterprises`;
    let description = document.querySelector('meta[name="description"]');
    if (!description) {
      description = document.createElement('meta');
      description.setAttribute('name', 'description');
      document.head.appendChild(description);
    }
    description.setAttribute('content', ('seo_description' in article && article.seo_description) || article.description);
    let canonical = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!canonical) { canonical = document.createElement('link'); canonical.rel = 'canonical'; document.head.appendChild(canonical); }
    canonical.href = `https://hynovaenterprises.com/resources/${article.slug}/`;
    return () => { document.title = 'HYNOVA Enterprises | Kenya Property Technology & Technical Solutions'; };
  }, [article]);

  return (
    <div className="bg-white">
      <section className="border-b border-[#EEECEC] bg-gradient-to-br from-white via-[#F0C9CB]/15 to-[#EEECEC]/40">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
          <a href="/resources/" onClick={(event) => { event.preventDefault(); onNavigate('resources'); }} className="inline-flex items-center gap-2 text-sm font-bold text-[#BB0D15] hover:text-[#920A10]"><ArrowLeft className="h-4 w-4" /> All resources</a>
          {'hero_image' in article && article.hero_image && <img src={'/'+article.hero_image.replace(/^\\/+/, '')} alt={article.hero_alt || article.title} className="mb-8 aspect-[16/9] w-full rounded-2xl object-cover" />}
          <div className="mt-8 max-w-3xl">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#817678]"><BookOpen className="h-4 w-4 text-[#BB0D15]" /><span>HYNOVA Resources</span><ChevronRight className="h-3 w-3" /><span>{article.category}</span></div>
            <h1 className="mt-4 text-3xl font-black leading-tight tracking-tight text-[#1E1B1C] sm:text-4xl lg:text-5xl">{article.title}</h1>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-[#5C4D50] sm:text-lg">{article.description}</p>
          </div>
        </div>
      </section>
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[minmax(0,1fr)_300px] lg:px-8">
        <article className="max-w-3xl">
          <p className="mb-8 text-lg leading-relaxed text-[#332d2e]">{article.intro}</p>
          {article.sections.map((section) => (
            <section key={section.heading} className="mb-9">
              <h2 className="mb-3 text-xl font-extrabold text-[#1E1B1C] sm:text-2xl">{section.heading}</h2>
              {section.paragraphs.map((paragraph) => <p key={paragraph} className="mb-3 text-base leading-8 text-[#5C4D50]">{paragraph}</p>)}
              {section.bullets && <ul className="ml-5 list-disc space-y-2 text-base leading-7 text-[#5C4D50]">{section.bullets.map((item) => <li key={item}>{item}</li>)}</ul>}
            </section>
          ))}

          <section id="article-faqs" className="mt-12 scroll-mt-24">
            <p className="text-xs font-extrabold uppercase tracking-wider text-[#BB0D15]">Common questions</p>
            <h2 className="mt-2 text-2xl font-extrabold text-[#1E1B1C]">Frequently asked questions</h2>
            <div className="mt-5 divide-y divide-[#EEECEC] border-y border-[#EEECEC]">
              {faqs.map((faq) => (
                <details key={faq.question} className="group py-5">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-base font-bold text-[#1E1B1C]">{faq.question}<ChevronRight className="h-4 w-4 shrink-0 text-[#BB0D15] transition group-open:rotate-90" /></summary>
                  <p className="mt-3 pr-6 text-sm leading-7 text-[#5C4D50]">{faq.answer}</p>
                </details>
              ))}
            </div>
          </section>

          <div className="mt-10 rounded-2xl border border-[#DB7D81]/40 bg-[#F0C9CB]/20 p-6 sm:p-8">
            <h2 className="text-xl font-extrabold text-[#1E1B1C]">Need help assessing your property's security systems?</h2>
            <p className="mt-2 text-sm leading-relaxed text-[#5C4D50]">Share your property location, existing systems and the issues you are experiencing. HYNOVA will review your requirements and advise on the appropriate assessment and next steps.</p>
            <a href={campaignUrl} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#BB0D15] px-5 py-3 text-sm font-extrabold text-white transition hover:bg-[#920A10]">Assess My Property <ArrowRight className="h-4 w-4" /></a>
          </div>
        </article>
        <aside className="h-fit rounded-2xl border border-[#EEECEC] bg-[#FAF9F9] p-5">
          <p className="text-xs font-extrabold uppercase tracking-wider text-[#BB0D15]">Related guides</p>
          <div className="mt-3 space-y-1">
            {relatedArticles.map((item) => item && <a key={item.slug} href={`/resources/${item.slug}/`} onClick={(event) => { event.preventDefault(); onOpenArticle(item.slug); }} className="group flex w-full items-start justify-between gap-3 rounded-xl px-3 py-3 text-left text-sm font-bold text-[#5C4D50] transition hover:bg-white hover:text-[#BB0D15]"><span>{item.title}</span><ChevronRight className="mt-0.5 h-4 w-4 shrink-0" /></a>)}
          </div>
          <a href="/solutions/" className="mt-4 inline-flex items-center gap-2 text-sm font-extrabold text-[#BB0D15]">Explore HYNOVA solutions <ArrowRight className="h-4 w-4" /></a>
          <a href={campaignUrl} className="mt-4 flex items-center gap-2 rounded-xl bg-[#BB0D15] px-4 py-3 text-sm font-extrabold text-white">Assess My Property <ArrowRight className="h-4 w-4" /></a>
          <button onClick={() => onNavigate('resources')} className="mt-4 inline-flex items-center gap-2 text-sm font-extrabold text-[#BB0D15]">View all resources <ArrowRight className="h-4 w-4" /></button>
        </aside>
      </div>
    </div>
  );
};
