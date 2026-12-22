declare global {
  interface Window {
    turnstile?: {
      render: (container: string, options: {
        sitekey: string;
        callback: (token: string) => void;
        'expired-callback': () => void;
        'error-callback': () => void;
      }) => string;
    };
  }
}

import React, { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, LoaderCircle, MessageCircle, Phone, ShieldCheck } from 'lucide-react';
import { getApiUrl } from '../services/apiConfig';
import { KENYAN_COUNTIES } from '../data/mockData';

const services = [
  'CCTV installation',
  'Intruder alarm installation',
  'Electric fencing',
  'Automatic gate installation',
  'Biometric access control',
  'Video intercom installation',
  'Solar and backup power systems',
  'Structured network cabling',
  'CCTV maintenance',
  'Access control and intercom maintenance',
  'Gate automation maintenance',
  'Apartment security system maintenance',
  'Security system repairs and upgrades',
];

const inputClass = 'mt-1.5 w-full rounded-xl border border-[#DED9D9] bg-white px-4 py-3 text-sm text-[#1E1B1C] outline-none transition focus:border-[#BB0D15] focus:ring-2 focus:ring-[#BB0D15]/10';

type ApiResult = { success?: boolean; leadRef?: string; emailNotification?: string; error?: string };

export const PropertyAssessmentForm: React.FC = () => {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [propertyType, setPropertyType] = useState('Apartment block');
  const [service, setService] = useState('Apartment security system maintenance');
  const [county, setCounty] = useState('Nairobi');
  const [town, setTown] = useState('');
  const [systems, setSystems] = useState<string[]>(['CCTV']);
  const [details, setDetails] = useState('');
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState('');
  const [turnstileSiteKey, setTurnstileSiteKey] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileReady, setTurnstileReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [leadRef, setLeadRef] = useState('');
  const [emailStatus, setEmailStatus] = useState('');

  useEffect(() => {
    let active = true;
    fetch(getApiUrl('/api/leads'))
      .then((response) => response.json())
      .then((data: { success?: boolean; turnstileSiteKey?: string }) => {
        if (active && data.success && data.turnstileSiteKey) setTurnstileSiteKey(data.turnstileSiteKey);
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!turnstileSiteKey || leadRef) return;
    const renderWidget = () => {
      const container = document.getElementById('hynova-property-assessment-turnstile');
      if (!window.turnstile || !container || container.dataset.rendered === 'true') return;
      container.dataset.rendered = 'true';
      window.turnstile.render('#hynova-property-assessment-turnstile', {
        sitekey: turnstileSiteKey,
        callback: (token) => { setTurnstileToken(token); setTurnstileReady(true); },
        'expired-callback': () => { setTurnstileToken(''); setTurnstileReady(false); },
        'error-callback': () => { setTurnstileToken(''); setTurnstileReady(false); },
      });
    };
    if (window.turnstile) { renderWidget(); return; }
    let script = document.querySelector<HTMLScriptElement>('script[data-hynova-turnstile]');
    if (!script) {
      script = document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true;
      script.defer = true;
      script.dataset.hynovaTurnstile = 'true';
      document.head.appendChild(script);
    }
    const timer = window.setInterval(() => {
      if (window.turnstile) { renderWidget(); window.clearInterval(timer); }
    }, 150);
    return () => window.clearInterval(timer);
  }, [turnstileSiteKey, leadRef]);

  const toggleSystem = (item: string) => {
    setSystems((current) => current.includes(item) ? current.filter((value) => value !== item) : [...current, item]);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (!turnstileToken) { setError('Please complete the security check before submitting.'); return; }
    if (!consent) { setError('Please confirm that HYNOVA may contact you about this enquiry.'); return; }
    setBusy(true);
    const requestDetails = [
      'PROPERTY ASSESSMENT ENQUIRY',
      'Property type: ' + propertyType,
      'Systems involved: ' + (systems.join(', ') || 'Not specified'),
      'Additional details: ' + (details.trim() || 'The customer would like HYNOVA to discuss the property requirements.'),
    ].join('\n');
    try {
      const response = await fetch(getApiUrl('/api/leads'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'omit',
        body: JSON.stringify({
          service,
          details: requestDetails,
          county,
          town: town.trim(),
          name: name.trim(),
          phone: phone.trim(),
          email: email.trim(),
          consent,
          turnstileToken,
          website,
          source: 'property-assessment',
        }),
      });
      const contentType = response.headers.get('content-type') || '';
      if (!contentType.toLowerCase().includes('application/json')) {
        throw new Error('The enquiry service returned an unexpected response. Please try again or call HYNOVA on 0727 547 310.');
      }
      const result = await response.json() as ApiResult;
      if (!response.ok || !result.success || !result.leadRef) {
        throw new Error(result.error || 'We could not submit your enquiry. Please try again.');
      }
      setLeadRef(result.leadRef);
      setEmailStatus(result.emailNotification || 'pending');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'We could not submit your enquiry. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const whatsappMessage = [
    'Hello HYNOVA, I have submitted a property assessment enquiry.',
    'Reference: ' + leadRef,
    'Property: ' + propertyType,
    'Service: ' + service,
    'Location: ' + town + ', ' + county,
    'Name: ' + name,
    'Please help me with the next steps.',
  ].join('\n');

  return (
    <section id="assess-property" className="scroll-mt-24 border-t border-[#EEECEC] bg-[#FAF8F8] py-14 sm:py-20">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 lg:grid-cols-[0.8fr_1.2fr] lg:px-8">
        <div className="max-w-xl">
          <span className="inline-flex items-center gap-2 rounded-full bg-[#F0C9CB]/45 px-3 py-1.5 text-xs font-bold text-[#BB0D15]"><ShieldCheck className="h-4 w-4" /> PROPERTY ASSESSMENT</span>
          <h2 className="mt-4 text-3xl font-black tracking-tight text-[#1E1B1C] sm:text-4xl">Tell us about your property.</h2>
          <p className="mt-4 text-sm leading-relaxed text-[#5C4D50] sm:text-base">Share a few details about the property and the systems you need help with. HYNOVA will review your enquiry and contact you to discuss the appropriate next step.</p>
          <div className="mt-6 space-y-3 text-sm text-[#5C4D50]">
            <p className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#BB0D15]" /> No payment is taken through this enquiry form.</p>
            <p className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#BB0D15]" /> A site assessment can be discussed where the project requires physical verification.</p>
            <p className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#BB0D15]" /> Your enquiry is acknowledged by email after successful submission.</p>
          </div>
        </div>

        <div className="rounded-3xl border border-[#EEECEC] bg-white p-5 shadow-sm sm:p-8">
          {!leadRef ? (
            <form onSubmit={submit} className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-xs font-bold text-[#332D2E]">Full name *
                  <input required maxLength={120} autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Your full name" className={inputClass} />
                </label>
                <label className="block text-xs font-bold text-[#332D2E]">Phone number *
                  <input required type="tel" autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="07XX XXX XXX" className={inputClass} />
                </label>
                <label className="block text-xs font-bold text-[#332D2E] sm:col-span-2">Email address *
                  <input required type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" className={inputClass} />
                </label>
                <label className="block text-xs font-bold text-[#332D2E]">Property type *
                  <select required value={propertyType} onChange={(event) => setPropertyType(event.target.value)} className={inputClass}>
                    <option>Apartment block</option><option>Residential estate / gated community</option><option>Private home</option><option>Commercial building / office</option><option>School / institution</option><option>Retail / hospitality property</option><option>Other</option>
                  </select>
                </label>
                <label className="block text-xs font-bold text-[#332D2E]">What do you need help with? *
                  <select required value={service} onChange={(event) => setService(event.target.value)} className={inputClass}>
                    {services.map((item) => <option key={item} value={item}>{item}</option>)}
                  </select>
                </label>
                <label className="block text-xs font-bold text-[#332D2E]">County *
                  <select required value={county} onChange={(event) => setCounty(event.target.value)} className={inputClass}>
                    {KENYAN_COUNTIES.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}
                  </select>
                </label>
                <label className="block text-xs font-bold text-[#332D2E]">Town / estate / area *
                  <input required maxLength={120} value={town} onChange={(event) => setTown(event.target.value)} placeholder="e.g. Kilimani, Ruiru, Kitengela" className={inputClass} />
                </label>
              </div>

              <fieldset className="rounded-2xl border border-[#EEECEC] p-4">
                <legend className="px-1 text-xs font-bold text-[#332D2E]">Which systems are installed or required?</legend>
                <div className="mt-2 grid gap-3 sm:grid-cols-2">
                  {['CCTV','Access control','Intercom','Electric fencing','Automatic gate','Networking','Solar / backup power','Other property systems'].map((item) => (
                    <label key={item} className="flex items-center gap-2 text-sm text-[#5C4D50]"><input type="checkbox" checked={systems.includes(item)} onChange={() => toggleSystem(item)} className="h-4 w-4 accent-[#BB0D15]" />{item}</label>
                  ))}
                </div>
              </fieldset>

              <label className="block text-xs font-bold text-[#332D2E]">Tell us a little more (optional)
                <textarea rows={4} maxLength={1800} value={details} onChange={(event) => setDetails(event.target.value)} placeholder="Describe the property, the issue you are experiencing, or the work you would like assessed." className={inputClass + ' resize-y'} />
              </label>

              <label className="flex items-start gap-2 text-xs leading-relaxed text-[#5C4D50]">
                <input required type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[#BB0D15]" />
                I agree that HYNOVA Enterprises may use these details to respond to and follow up on my property enquiry.
              </label>

              <div className="rounded-xl border border-[#EEECEC] p-4">
                <p className="mb-2 text-xs font-bold text-[#332D2E]">Security verification</p>
                <div id="hynova-property-assessment-turnstile" className="min-h-[65px]" />
                {!turnstileSiteKey && <p className="text-xs text-[#716669]">Security verification is loading. If it does not appear, refresh the page or call HYNOVA on 0727 547 310.</p>}
                {turnstileReady && <p className="mt-1 text-xs text-emerald-700">Security check completed.</p>}
              </div>

              <input aria-hidden="true" tabIndex={-1} autoComplete="off" value={website} onChange={(event) => setWebsite(event.target.value)} className="hidden" />
              {error && <p role="alert" className="rounded-xl border border-[#BB0D15]/30 bg-[#F1CFD0]/30 p-3 text-sm text-[#920A10]">{error}</p>}
              <button type="submit" disabled={busy} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#BB0D15] px-6 py-3 text-sm font-extrabold text-white transition hover:bg-[#920A10] disabled:cursor-not-allowed disabled:opacity-60">
                {busy ? <><LoaderCircle className="h-4 w-4 animate-spin" /> Submitting enquiry…</> : <>Submit property enquiry <ArrowRight className="h-4 w-4" /></>}
              </button>
              <p className="text-center text-[11px] leading-relaxed text-[#817678]">Submitting this form does not confirm a site visit or quotation. HYNOVA will contact you to discuss the next step.</p>
            </form>
          ) : (
            <div className="py-5 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#F1CFD0]/50 text-[#BB0D15]"><CheckCircle2 className="h-8 w-8" /></div>
              <p className="mt-5 text-xs font-extrabold uppercase tracking-wider text-[#BB0D15]">Enquiry submitted</p>
              <h3 className="mt-2 text-2xl font-black text-[#1E1B1C]">Thank you, {name}.</h3>
              <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-[#5C4D50]">Your property enquiry has been recorded. Your reference is <strong className="text-[#BB0D15]">{leadRef}</strong>. HYNOVA will review the details and contact you.</p>
              <p className="mt-3 text-xs text-[#716669]">{emailStatus === 'sent' ? 'An acknowledgement email has been sent to your email address.' : 'Your enquiry is recorded. If the acknowledgement email does not arrive, please contact HYNOVA directly.'}</p>
              <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
                <a href={'https://wa.me/254727547310?text=' + encodeURIComponent(whatsappMessage)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#128C7E] px-5 py-3 text-sm font-bold text-white"><MessageCircle className="h-4 w-4" /> Continue on WhatsApp</a>
                <a href="tel:+254727547310" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#DED9D9] px-5 py-3 text-sm font-bold text-[#2D2D2D]"><Phone className="h-4 w-4" /> Call HYNOVA</a>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
