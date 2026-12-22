import React, { useEffect } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, ChevronRight } from 'lucide-react';
import { AppView } from '../types';
import { resourceArticles } from './ResourcesView';

interface ResourceArticleViewProps {
  slug: string;
  onNavigate: (view: AppView) => void;
  onOpenArticle: (slug: string) => void;
}

export const ResourceArticleView: React.FC<ResourceArticleViewProps> = ({ slug, onNavigate, onOpenArticle }) => {
  const article = resourceArticles.find((item) => item.slug === slug) || resourceArticles[0];

  useEffect(() => {
    document.title = `${article.title} | HYNOVA Enterprises`;
    let description = document.querySelector('meta[name="description"]');
    if (!description) {
      description = document.createElement('meta');
      description.setAttribute('name', 'description');
      document.head.appendChild(description);
    }
    description.setAttribute('content', article.description);
    let canonical = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!canonical) { canonical = document.createElement('link'); canonical.rel = 'canonical'; document.head.appendChild(canonical); }
    canonical.href = `https://hynovaenterprises.com/resources/${article.slug}/`;
    return () => { document.title = 'HYNOVA Enterprises | Kenya Property Technology & Technical Solutions'; };
  }, [article]);

  return (
    <div className="bg-white">
      <section className="border-b border-[#EEECEC] bg-gradient-to-br from-white via-[#F0C9CB]/15 to-[#EEECEC]/40">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
          <button onClick={() => onNavigate('resources')} className="inline-flex items-center gap-2 text-sm font-bold text-[#BB0D15] hover:text-[#920A10]"><ArrowLeft className="h-4 w-4" /> All resources</button>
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
          <div className="mt-10 rounded-2xl border border-[#DB7D81]/40 bg-[#F0C9CB]/20 p-6 sm:p-8">
            <h2 className="text-xl font-extrabold text-[#1E1B1C]">Need help with your property's technical systems?</h2>
            <p className="mt-2 text-sm leading-relaxed text-[#5C4D50]">HYNOVA coordinates assessments, quotations, equipment sourcing and vetted specialist contractors for agreed property technology projects.</p>
            <a href="https://wa.me/254727547310" target="_blank" rel="noopener noreferrer" className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#BB0D15] px-5 py-3 text-sm font-extrabold text-white transition hover:bg-[#920A10]">Talk to HYNOVA <ArrowRight className="h-4 w-4" /></a>
          </div>
        </article>
        <aside className="h-fit rounded-2xl border border-[#EEECEC] bg-[#FAF9F9] p-5">
          <p className="text-xs font-extrabold uppercase tracking-wider text-[#BB0D15]">More resources</p>
          <div className="mt-3 space-y-1">
            {resourceArticles.filter((item) => item.slug !== article.slug).map((item) => <button key={item.slug} onClick={() => onOpenArticle(item.slug)} className="group flex w-full items-start justify-between gap-3 rounded-xl px-3 py-3 text-left text-sm font-bold text-[#5C4D50] transition hover:bg-white hover:text-[#BB0D15]"><span>{item.title}</span><ChevronRight className="mt-0.5 h-4 w-4 shrink-0" /></button>)}
          </div>
          <button onClick={() => onNavigate('resources')} className="mt-4 inline-flex items-center gap-2 text-sm font-extrabold text-[#BB0D15]">View all resources <ArrowRight className="h-4 w-4" /></button>
        </aside>
      </div>
    </div>
  );
};
