declare global { interface Window { turnstile?: { render: (container: string, options: { sitekey: string; callback: (token: string) => void; 'expired-callback': () => void; 'error-callback': () => void }) => string } } }

import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, MapPin, MessageCircle, ShieldCheck } from 'lucide-react';
import { getApiUrl } from '../services/apiConfig';
import { KENYAN_COUNTIES } from '../data/mockData';
import { CustomerPricingAgent } from './CustomerPricingAgent';
import { SERVICE_CATEGORIES } from '../data/hynovaPricingPolicy';

type Service = string;

type LeadResponse = { success?: boolean; leadRef?: string; emailNotification?: string; error?: string };

const services: Service[] = SERVICE_CATEGORIES.map((item) => item.label);

const inputClass = 'w-full rounded-xl border border-[#ded9d9] bg-white px-4 py-3 text-sm text-[#1E1B1C] outline-none transition focus:border-[#C01E25] focus:ring-2 focus:ring-[#C01E25]/10';

export const GuidedDiscovery: React.FC<{ initialCounty?: string }> = ({ initialCounty = 'Nairobi County' }) => {
  const [step, setStep] = useState(0);
  const [service, setService] = useState<Service | ''>('');
  const [details, setDetails] = useState('');
  const [pricingSummary, setPricingSummary] = useState('');
  const [county, setCounty] = useState(() => {
    const requested = initialCounty.replace(/ County$/i, '').trim().toLowerCase();
    return KENYAN_COUNTIES.find((item) => item.name.toLowerCase() === requested)?.name || 'Nairobi';
  });
  const [town, setTown] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [leadRef, setLeadRef] = useState('');
  const [emailStatus, setEmailStatus] = useState('');
  const [turnstileSiteKey, setTurnstileSiteKey] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileReady, setTurnstileReady] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(getApiUrl('/api/leads')).then((response) => response.json()).then((data: { success?: boolean; turnstileSiteKey?: string }) => {
      if (active && data.success && data.turnstileSiteKey) setTurnstileSiteKey(data.turnstileSiteKey);
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!turnstileSiteKey || step !== 5 || leadRef) return;
    const renderWidget = () => {
      const container = document.getElementById('hynova-customer-turnstile');
      if (!window.turnstile || !container || container.dataset.rendered === 'true') return;
      container.dataset.rendered = 'true';
      window.turnstile.render('#hynova-customer-turnstile', {
        sitekey: turnstileSiteKey,
        callback: (token: string) => { setTurnstileToken(token); setTurnstileReady(true); },
        'expired-callback': () => { setTurnstileToken(''); setTurnstileReady(false); },
        'error-callback': () => { setTurnstileToken(''); setTurnstileReady(false); }
      });
    };
    if (window.turnstile) { renderWidget(); return; }
    let script = document.querySelector<HTMLScriptElement>('script[data-hynova-turnstile]');
    if (!script) { script = document.createElement('script'); script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; script.async = true; script.defer = true; script.dataset.hynovaTurnstile = 'true'; document.head.appendChild(script); }
    const timer = window.setInterval(() => { if (window.turnstile) { renderWidget(); window.clearInterval(timer); } }, 150);
    return () => window.clearInterval(timer);
  }, [turnstileSiteKey, step, leadRef]);

  const steps = ['Choose a service', 'Tell us what you want to achieve', 'Size & price guide', 'Location', 'Your contact', 'Review'];
  const progress = useMemo(() => ((step + 1) / steps.length) * 100, [step]);

  const validPhone = /^((\+?254)|0)?[17]\d{8}$/.test(phone.replace(/[\s-]/g, ''));
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const canContinue = step === 0 ? Boolean(service)
    : step === 1 ? details.trim().length >= 8
    : step === 2 ? true
    : step === 3 ? Boolean(county && town.trim())
    : step === 4 ? Boolean(name.trim() && validPhone && validEmail && consent)
    : true;

  const submit = async () => {
    if (!turnstileToken) { setError('Please complete the security check before submitting.'); return; }
    setBusy(true);
    setError('');
    try {
      const response = await fetch(getApiUrl('/api/leads'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'omit',
        body: JSON.stringify({
          service,
          details: [details.trim(), pricingSummary].filter(Boolean).join('\n\n'),
          county,
          town: town.trim(),
          name: name.trim(),
          phone: phone.trim(),
          email: email.trim(),
          consent,
          turnstileToken,
          website,
          source: 'public-guided-discovery'
        })
      });
      const contentType = response.headers.get('content-type') || '';
      let result: LeadResponse;
      if (contentType.toLowerCase().includes('application/json')) {
        try {
          result = await response.json() as LeadResponse;
        } catch {
          throw new Error('The enquiry service returned an unreadable response. Please try again or contact HYNOVA on 0727 547 310.');
        }
      } else {
        const responseText = await response.text();
        console.error('HYNOVA enquiry API returned a non-JSON response', {
          status: response.status,
          contentType,
          responsePreview: responseText.slice(0, 160)
        });
        throw new Error(
          response.status === 404
            ? 'The enquiry service is currently unavailable. Please contact HYNOVA on 0727 547 310.'
            : `The enquiry service returned an unexpected response (HTTP ${response.status}). Please try again or contact HYNOVA on 0727 547 310.`
        );
      }
      if (!response.ok || !result.success || !result.leadRef) {
        throw new Error(result.error || 'We could not save your request. Please try again.');
      }
      setLeadRef(result.leadRef);
      setEmailStatus(result.emailNotification || 'pending');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'We could not save your request. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const openWhatsApp = () => {
    const summary = [
      'Jambo HYNOVA, I have submitted a request and would like to arrange a site survey.',
      `Enquiry reference: ${leadRef}`,
      `Service requested: ${service}`,
      `My request: ${details.trim()}`,
      pricingSummary,
      `Location: ${town.trim()}, ${county}`,
      `Name: ${name.trim()}`,
      `Phone: ${phone.trim()}`,
      'Please contact me to agree on the survey arrangements.'
    ].join('\n');
    window.open(`https://wa.me/254727547310?text=${encodeURIComponent(summary)}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <section className="bg-[#faf8f8] min-h-[75vh] py-10 sm:py-16">
      <div className="mx-auto max-w-3xl px-4 sm:px-6">
        <div className="text-center mb-8 sm:mb-10">
          <span className="inline-flex items-center gap-2 rounded-full bg-[#F0C9CB]/40 px-3 py-1.5 text-xs font-bold text-[#A71920]">
            <ShieldCheck className="h-4 w-4" /> HYNOVA • Kenya
          </span>
          <h1 className="mt-4 text-3xl sm:text-5xl font-black tracking-tight text-[#1E1B1C]">
            Start with what you need.
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-sm sm:text-base leading-relaxed text-[#665b5d]">
            Tell us a little about your project. We’ll help you take the next step—without overwhelming you with technical questions.
          </p>
        </div>

        {!leadRef ? (
          <div className="rounded-3xl border border-[#ece6e6] bg-white p-5 sm:p-8 shadow-sm">
            <div className="mb-7">
              <div className="flex items-center justify-between text-xs font-semibold text-[#6c6263]">
                <span>Step {step + 1} of {steps.length}</span>
                <span>{steps[step]}</span>
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#f0ebeb]">
                <div className="h-full rounded-full bg-[#C01E25] transition-all" style={{ width: `${progress}%` }} />
              </div>
            </div>

            {step === 0 && (
              <div>
                <h2 className="text-xl sm:text-2xl font-extrabold text-[#1E1B1C]">What do you need help with?</h2>
                <p className="mt-2 text-sm text-[#6c6263]">Choose the service you are asking about. You can tell us about another need later.</p>
                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  {services.map((item) => (
                    <button key={item} type="button" onClick={() => setService(item)}
                      className={`rounded-2xl border p-4 text-left text-sm font-bold transition ${service === item ? 'border-[#C01E25] bg-[#fff5f5] text-[#A71920] ring-2 ring-[#C01E25]/10' : 'border-[#e8e2e2] hover:border-[#c9bcbc] text-[#332d2e]'}`}>
                      {item}
                      <span className="mt-1 block text-xs font-normal text-[#817678]">{service === item ? 'Selected' : 'Tap to select'}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {step === 1 && (
              <div>
                <h2 className="text-xl sm:text-2xl font-extrabold text-[#1E1B1C]">Tell us what you want to achieve with {service.toLowerCase()}.</h2>
                <p className="mt-2 text-sm text-[#6c6263]">{({ 'CCTV installation':'Tell us which areas need monitoring, whether this is for a home, shop, farm, ranch, conservancy, wildlife research site or business, and what you want the cameras to help you protect.', 'Intruder alarm installation':'Tell us the type of property, how many doors/windows or areas need protection, and whether you need app/SMS alerts, panic buttons or remote arming.','Electric fencing':'Describe the property boundary, existing wall or fence, and the security concern you want the electric fence to address.','Razor wire installation':'Tell us about the perimeter wall or fence, its approximate length and the areas that need additional protection.','Automatic gate installation':'Describe your gate type, approximate width and weight, and whether you need a new motor or replacement.','Biometric access control':'Tell us how many doors or entry points need controlled access and whether you need fingerprint, face or card access.','Video intercom installation':'Tell us where the outdoor gate station and indoor screens are needed, and how many homes or units should connect.','Solar and backup power systems':'List the appliances or equipment you want powered, how long backup should last and whether you need solar generation or backup only.','Structured network cabling':'Tell us how many rooms, offices or network points need connections and whether this is a new installation or an upgrade.','Google Business Profile setup':'Tell us your business name, town, business type and whether you already have a Google Business Profile.','Website design and development':'Tell us what your business does, who the website should serve and whether you need enquiries, bookings or online sales.' } as Record<string,string>)[service] || 'Describe the result you want from this service.'}</p>
                <label className="mt-5 block text-sm font-semibold text-[#332d2e]">Your request
                  <textarea rows={5} maxLength={1200} value={details} onChange={(e) => setDetails(e.target.value)}
                    placeholder={({ 'CCTV installation':'I need cameras for my shop, farm or remote wildlife monitoring site…','Intruder alarm installation':'I need an alarm system for my shop with door sensors and phone alerts…','Electric fencing':'I need an electric fence around my 50 × 100 ft property…','Razor wire installation':'I need razor wire installed along the top of my perimeter wall…','Automatic gate installation':'I have a sliding gate about 4 metres wide and need automation…','Biometric access control':'I need fingerprint access on 3 office doors…','Video intercom installation':'I need a gate station and indoor screens for 8 apartments…','Solar and backup power systems':'I need to power lights, a fridge and Wi-Fi during outages…','Structured network cabling':'I need 12 network points across 4 office rooms…','Google Business Profile setup':'I run a salon in Nakuru and need my business to appear on Google Maps…','Website design and development':'I need a 5-page website with services, contact details and WhatsApp enquiries…' } as Record<string,string>)[service] || 'Describe what you need…'}
                    className={`${inputClass} mt-2 resize-y`} />
                </label>
                <p className="mt-2 text-xs text-[#817678]">{details.length}/1200 characters. We will not add services you have not requested.</p>
              </div>
            )}

            {step === 2 && <CustomerPricingAgent service={service} onQuote={setPricingSummary} />}

            {step === 3 && (
              <div>
                <h2 className="text-xl sm:text-2xl font-extrabold text-[#1E1B1C]">Where is the property?</h2>
                <p className="mt-2 text-sm text-[#6c6263]">We only need the county and nearest town or area for now.</p>
                <label className="mt-5 block text-sm font-semibold text-[#332d2e]">County
                  <select value={county} onChange={(e) => setCounty(e.target.value)} className={`${inputClass} mt-2`}>
                    {KENYAN_COUNTIES.map((item) => <option key={item.code} value={item.name}>{item.name}</option>)}
                  </select>
                </label>
                <label className="mt-4 block text-sm font-semibold text-[#332d2e]">Town, estate or area
                  <input value={town} onChange={(e) => setTown(e.target.value)} maxLength={120} placeholder="e.g. Ruaka, Karen, Nyali" className={`${inputClass} mt-2`} />
                </label>
              </div>
            )}

            {step === 4 && (
              <div>
                <h2 className="text-xl sm:text-2xl font-extrabold text-[#1E1B1C]">How can we reach you?</h2>
                <p className="mt-2 text-sm text-[#6c6263]">No account or password is needed to make an enquiry.</p>
                <label className="mt-5 block text-sm font-semibold text-[#332d2e]">Your name
                  <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} autoComplete="name" className={`${inputClass} mt-2`} />
                </label>
                <label className="mt-4 block text-sm font-semibold text-[#332d2e]">Phone number
                  <input value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={20} type="tel" autoComplete="tel" placeholder="07XX XXX XXX" className={`${inputClass} mt-2`} />
                  {phone && !validPhone && <span className="mt-1 block text-xs font-normal text-rose-700">Enter a valid Kenyan mobile number, e.g. 0712 345 678.</span>}
                </label>
                <label className="mt-4 block text-sm font-semibold text-[#332d2e]">Email address (required)
                  <input value={email} onChange={(e) => setEmail(e.target.value)} maxLength={160} type="email" required autoComplete="email" placeholder="you@example.com" className={`${inputClass} mt-2`} />
                  {email && !validEmail && <span className="mt-1 block text-xs font-normal text-rose-700">Enter a valid email address. We will send you a copy of this enquiry.</span>}
                </label>
                <label className="mt-5 flex items-start gap-3 text-xs leading-relaxed text-[#665b5d]">
                  <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#C01E25]" />
                  <span>I agree that HYNOVA may contact me about this request and arrange a site survey if needed.</span>
                </label>
                <input aria-hidden="true" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} className="hidden" />
              </div>
            )}

            {step === 5 && (
              <div>
                <h2 className="text-xl sm:text-2xl font-extrabold text-[#1E1B1C]">Check your request.</h2>
                <p className="mt-2 text-sm text-[#6c6263]">We’ll send these details to our team and email you a copy. Nothing extra will be added to your request.</p>
                <dl className="mt-5 divide-y divide-[#eee8e8] rounded-2xl border border-[#eee8e8] px-4">
                  {[
                    ['Service', service],
                    ['What you need', details],
                    ['Sizing / estimate', pricingSummary || 'To be confirmed by HYNOVA'],
                    ['Location', `${town}, ${county}`],
                    ['Name', name],
                    ['Phone', phone],
                    ['Email', email]
                  ].map(([label, value]) => <div key={label} className="py-3"><dt className="text-xs font-semibold text-[#817678]">{label}</dt><dd className="mt-1 whitespace-pre-wrap break-words text-sm text-[#332d2e]">{value}</dd></div>)}
                </dl>
                <p className="mt-4 rounded-xl bg-[#f7f3f3] p-3 text-xs leading-relaxed text-[#665b5d]">
                  Any displayed price is an indicative estimate based on the published HYNOVA schedule, not a final quotation. A site survey confirms the final scope, measurements, transport and any excluded items.
                </p>
                <div className="mt-5 rounded-xl border border-[#eee8e8] p-4">
                  <p className="mb-2 text-sm font-semibold text-[#332d2e]">Security verification</p>
                  <p className="mb-3 text-xs text-[#665b5d]">Complete this quick Cloudflare security check to protect your enquiry from automated spam.</p>
                  <div id="hynova-customer-turnstile" className="min-h-[65px]"></div>
                  {!turnstileSiteKey && <p className="text-xs text-amber-800">Security verification is loading. If it does not appear, refresh the page or contact HYNOVA.</p>}
                  {turnstileReady && <p className="text-xs text-emerald-700">Security check completed.</p>}
                </div>
              </div>
            )}

            {error && <p role="alert" className="mt-5 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
            <div className="mt-8 flex items-center justify-between gap-3 border-t border-[#eee8e8] pt-5">
              <button type="button" disabled={step === 0 || busy} onClick={() => setStep((value) => Math.max(0, value - 1))}
                className="inline-flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-bold text-[#665b5d] hover:bg-[#f7f3f3] disabled:invisible">
                <ArrowLeft className="h-4 w-4" /> Back
              </button>
              {step < 5 ? (
                <button type="button" disabled={!canContinue} onClick={() => setStep((value) => Math.min(5, value + 1))}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#C01E25] px-5 py-3 text-sm font-bold text-white hover:bg-[#a71920] disabled:cursor-not-allowed disabled:opacity-40">
                  Continue <ArrowRight className="h-4 w-4" />
                </button>
              ) : (
                <button type="button" disabled={busy} onClick={submit}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#C01E25] px-5 py-3 text-sm font-bold text-white hover:bg-[#a71920] disabled:opacity-50">
                  {busy ? 'Sending request…' : 'Submit enquiry'} <ArrowRight className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="rounded-3xl border border-[#e8e2e2] bg-white p-6 sm:p-10 text-center shadow-sm">
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
            <h2 className="mt-4 text-2xl font-black text-[#1E1B1C]">Your request has been received.</h2>
            <p className="mt-2 text-sm text-[#665b5d]">Your reference number is <strong className="text-[#C01E25]">{leadRef}</strong>.</p>
            <p className="mx-auto mt-4 max-w-lg text-sm leading-relaxed text-[#665b5d]">This is an enquiry, not a confirmed survey booking or final quotation. Our team will review exactly what you submitted and contact you to agree on the next step.</p>
            <div className="mt-7 flex flex-col sm:flex-row justify-center gap-3">
              <button type="button" onClick={openWhatsApp} className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#128C55] px-5 py-3 text-sm font-bold text-white hover:bg-[#0f7549]">
                <MessageCircle className="h-4 w-4" /> Continue on WhatsApp
              </button>
              <a href="tel:+254727547310" className="rounded-xl border border-[#e8e2e2] px-5 py-3 text-sm font-bold text-[#332d2e]">Call HYNOVA</a>
            </div>
            <p className="mt-5 text-xs text-[#817678]">{emailStatus === 'sent' ? 'The HYNOVA team notification was sent.' : 'Your enquiry is saved. Email notification status will be handled by the operations team.'}</p>
          </div>
        )}
        <div className="mt-6 flex items-center justify-center gap-2 text-center text-xs text-[#817678]">
          <MapPin className="h-3.5 w-3.5" /> HYNOVA Enterprises • Kenya
        </div>
      </div>
    </section>
  );
};
