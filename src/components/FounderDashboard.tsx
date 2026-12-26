import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, ArrowDownRight, ArrowUpRight, BriefcaseBusiness, CalendarClock, CheckCircle2, CircleAlert, Coins, LogOut, RefreshCw, ShieldCheck, Users, Wrench } from 'lucide-react';
import { getApiUrl, getAuthHeaders } from '../services/apiConfig';

type Metric = Record<string, number | string | null | undefined>;
type Overview = {
  success: boolean;
  asOf: string;
  business: {
    enquiries: Metric;
    quotations: Metric;
    projects: Metric;
    orders: Metric;
    invoices: Metric;
    payments: Metric;
    technicianNetwork: Metric;
    team: Metric;
  };
  recentUpdates: Array<{ area: string; status: string; at: string }>;
  dataNotes: Record<string, string>;
};

const n = (value: unknown) => Number(value || 0);
const count = (value: unknown) => n(value).toLocaleString('en-KE');
const kes = (value: unknown) => 'KES ' + n(value).toLocaleString('en-KE', { maximumFractionDigits: 0 });
const dateTime = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short' });
};

const MetricCard: React.FC<{ label: string; value: string; detail: string; icon: React.ElementType; tone?: 'red' | 'dark' | 'neutral' }> = ({ label, value, detail, icon: Icon, tone = 'neutral' }) => (
  <article className="rounded-2xl border border-[#E7E1E1] bg-white p-5 shadow-sm">
    <div className="flex items-center justify-between gap-3">
      <p className="text-sm font-semibold text-[#5C4D50]">{label}</p>
      <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${tone === 'red' ? 'bg-[#F1CFD0] text-[#920A10]' : tone === 'dark' ? 'bg-[#2D2D2D] text-white' : 'bg-[#F5F3F3] text-[#5C4D50]'}`}><Icon size={19} aria-hidden="true" /></span>
    </div>
    <p className="mt-4 text-2xl font-black tracking-tight text-[#2D2D2D] sm:text-3xl">{value}</p>
    <p className="mt-1 text-xs leading-5 text-[#777]">{detail}</p>
  </article>
);

const Breakdown: React.FC<{ title: string; description: string; rows: Array<{ label: string; value: number; color?: string }> }> = ({ title, description, rows }) => {
  const total = rows.reduce((sum, row) => sum + row.value, 0);
  return <section className="rounded-2xl border border-[#E7E1E1] bg-white p-5">
    <h3 className="font-extrabold text-[#2D2D2D]">{title}</h3>
    <p className="mt-1 text-xs text-[#777]">{description}</p>
    <div className="mt-5 space-y-4">
      {rows.map(row => <div key={row.label}>
        <div className="mb-1.5 flex items-center justify-between gap-3 text-sm"><span className="text-[#51484A]">{row.label}</span><strong className="tabular-nums text-[#2D2D2D]">{count(row.value)}</strong></div>
        <div className="h-2 overflow-hidden rounded-full bg-[#F1EEEE]" role="progressbar" aria-label={row.label} aria-valuemin={0} aria-valuemax={total || 1} aria-valuenow={row.value}>
          <div className={`h-full rounded-full ${row.color || 'bg-[#BB0D15]'}`} style={{ width: `${total ? Math.max(0, Math.min(100, row.value / total * 100)) : 0}%` }} />
        </div>
      </div>)}
      {total === 0 && <p className="text-sm text-[#777]">No records have been recorded in this category yet.</p>}
    </div>
  </section>;
};

export const FounderDashboard: React.FC<{ onSignOut: () => void }> = ({ onSignOut }) => {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (quiet = false) => {
    if (quiet) setRefreshing(true); else setLoading(true);
    setError('');
    try {
      const response = await fetch(getApiUrl('/api/founder/overview'), {
        method: 'GET', credentials: 'include', headers: await getAuthHeaders()
      });
      const data = await response.json() as Overview & { error?: string };
      if (!response.ok || !data.success) throw new Error(data.error || 'The founder overview could not be loaded.');
      setOverview(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The founder overview could not be loaded.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const priorities = useMemo(() => {
    if (!overview) return [];
    const b = overview.business;
    const items = [
      { label: 'New customer enquiries need follow-up', value: n(b.enquiries.new_count), detail: 'Review the sales response queue.' },
      { label: 'Technician applications awaiting review', value: n(b.technicianNetwork.pending) + n(b.technicianNetwork.under_verification), detail: 'Keep the vetted contractor network moving.' },
      { label: 'Projects awaiting dispatch', value: n(b.projects.awaiting_dispatch), detail: 'Check resource allocation and next steps.' },
      { label: 'Invoices issued but not yet paid', value: n(b.invoices.issued), detail: 'Finance should reconcile outstanding invoices.' }
    ].filter(item => item.value > 0);
    return items;
  }, [overview]);

  const b = overview?.business;
  return <main className="min-h-screen bg-[#F6F5F5] px-4 py-6 sm:px-7 lg:px-10">
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="overflow-hidden rounded-3xl bg-[#2D2D2D] text-white shadow-lg">
        <div className="flex flex-wrap items-start justify-between gap-5 p-6 sm:p-8">
          <div className="max-w-3xl">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#E6A4A7]">HYNOVA ENTERPRISES · FOUNDER VIEW</p>
            <h1 className="mt-2 text-3xl font-black sm:text-4xl">Founder Dashboard</h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-white/75">A business-wide view of growth, delivery, cash collection, people and the decisions that need leadership attention.</p>
            <div className="mt-4 flex items-center gap-2 text-xs text-white/65"><ShieldCheck size={15} /> Read-only executive overview · Verified production records</div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => void load(true)} disabled={refreshing || loading} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/30 px-4 py-2.5 text-sm font-bold hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-60">
              <RefreshCw size={16} className={refreshing ? 'animate-spin' : ''} /> Refresh
            </button>
            <button onClick={onSignOut} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-[#2D2D2D] hover:bg-[#F1CFD0] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
              <LogOut size={16} /> Sign out
            </button>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-px bg-white/10 sm:grid-cols-3">
          <div className="bg-[#1D1D1D]/70 px-6 py-4"><p className="text-xs text-white/60">Business principle</p><p className="mt-1 font-bold">Coordinated technical delivery</p></div>
          <div className="bg-[#1D1D1D]/70 px-6 py-4"><p className="text-xs text-white/60">Strategic ambition</p><p className="mt-1 font-bold">Serve all 47 counties by 2030</p></div>
          <div className="bg-[#1D1D1D]/70 px-6 py-4"><p className="text-xs text-white/60">Brand promise</p><p className="mt-1 font-bold">LIMITLESS ACCESS</p></div>
        </div>
      </header>

      {loading && <section className="rounded-2xl border bg-white p-6 text-sm text-[#5C4D50]" role="status">Loading verified business performance…</section>}
      {error && <section className="rounded-2xl border border-red-200 bg-white p-5" role="alert"><div className="flex items-start gap-3"><CircleAlert className="mt-0.5 text-[#BB0D15]" /><div><h2 className="font-bold text-[#2D2D2D]">Dashboard data unavailable</h2><p className="mt-1 text-sm text-[#5C4D50]">{error}</p><button onClick={() => void load()} className="mt-3 min-h-11 rounded-xl bg-[#BB0D15] px-4 py-2 text-sm font-bold text-white">Try again</button></div></div></section>}

      {b && <>
        <section aria-labelledby="business-pulse-title">
          <div className="mb-3 flex items-end justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wider text-[#BB0D15]">Business pulse</p><h2 id="business-pulse-title" className="mt-1 text-xl font-black text-[#2D2D2D]">The numbers that matter</h2></div><p className="text-right text-xs text-[#777]">Live from HYNOVA production data</p></div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard label="Customer enquiries" value={count(b.enquiries.total)} detail={`${count(b.enquiries.new_count)} new · ${count(b.enquiries.converted)} converted`} icon={Activity} tone="red" />
            <MetricCard label="Active quotations" value={count(b.quotations.active)} detail={`Pipeline value ${kes(b.quotations.pipeline_kes)} · not recognised revenue`} icon={BriefcaseBusiness} />
            <MetricCard label="Active projects" value={count(b.projects.active)} detail={`${count(b.projects.awaiting_dispatch)} awaiting dispatch`} icon={Wrench} tone="dark" />
            <MetricCard label="Confirmed cash received" value={kes(b.payments.received_kes)} detail={`${kes(b.payments.received_this_month_kes)} this month · successful payments only`} icon={Coins} tone="red" />
          </div>
        </section>

        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard label="Outstanding invoices" value={kes(b.invoices.issued_kes)} detail={`${count(b.invoices.issued)} issued invoices`} icon={CalendarClock} />
          <MetricCard label="Orders" value={count(b.orders.total)} detail={`${count(b.orders.paid)} marked paid`} icon={CheckCircle2} />
          <MetricCard label="Technician applications" value={count(b.technicianNetwork.total)} detail={`${count(b.technicianNetwork.pending)} pending review · ${count(b.technicianNetwork.approved)} approved`} icon={Wrench} />
          <MetricCard label="Active team memberships" value={count(b.team.active)} detail={`${count(b.team.total)} total membership records`} icon={Users} />
        </section>

        <section className="grid gap-4 lg:grid-cols-2">
          <Breakdown title="Customer journey" description="How enquiries are moving through the pipeline." rows={[
            {label:'New',value:n(b.enquiries.new_count),color:'bg-[#BB0D15]'},
            {label:'In progress',value:n(b.enquiries.in_progress),color:'bg-[#D36267]'},
            {label:'Converted',value:n(b.enquiries.converted),color:'bg-[#2D2D2D]'}
          ]}/>
          <Breakdown title="Technician network" description="Contractor application and vetting status." rows={[
            {label:'Pending review',value:n(b.technicianNetwork.pending),color:'bg-[#BB0D15]'},
            {label:'Under verification',value:n(b.technicianNetwork.under_verification),color:'bg-[#D36267]'},
            {label:'Approved',value:n(b.technicianNetwork.approved),color:'bg-[#2D2D2D]'}
          ]}/>
        </section>

        <section className="grid gap-4 lg:grid-cols-[1.1fr_.9fr]">
          <div className="rounded-2xl border border-[#E7E1E1] bg-white p-5">
            <div className="flex items-center gap-2"><CircleAlert className="text-[#BB0D15]" size={19}/><h2 className="text-lg font-extrabold text-[#2D2D2D]">Leadership attention</h2></div>
            <p className="mt-1 text-sm text-[#777]">Items surfaced from current system records—not AI-generated assumptions.</p>
            <div className="mt-4 space-y-3">
              {priorities.length ? priorities.map(item=><div key={item.label} className="flex items-start justify-between gap-4 rounded-xl bg-[#F8F6F6] p-4"><div><p className="font-bold text-[#2D2D2D]">{item.label}</p><p className="mt-1 text-xs text-[#777]">{item.detail}</p></div><span className="rounded-lg bg-[#F1CFD0] px-3 py-1 text-sm font-black tabular-nums text-[#67070C]">{count(item.value)}</span></div>) : <div className="flex items-center gap-2 rounded-xl bg-[#EDF6EF] p-4 text-sm font-semibold text-[#27613B]"><CheckCircle2 size={18}/> No open attention flags from the current indicators.</div>}
            </div>
          </div>
          <div className="rounded-2xl border border-[#E7E1E1] bg-white p-5">
            <div className="flex items-center gap-2"><Activity className="text-[#BB0D15]" size={19}/><h2 className="text-lg font-extrabold text-[#2D2D2D]">CEO overview</h2></div>
            <div className="mt-4 space-y-4 text-sm leading-6 text-[#5C4D50]">
              <div><p className="font-bold text-[#2D2D2D]">Growth</p><p>Track enquiry response, quotation conversion and the value of active opportunities separately from cash collected.</p></div>
              <div><p className="font-bold text-[#2D2D2D]">Delivery</p><p>Monitor active jobs and dispatch readiness to keep customer commitments visible.</p></div>
              <div><p className="font-bold text-[#2D2D2D]">People and quality</p><p>Build a dependable vetted contractor network and keep application reviews moving.</p></div>
              <div><p className="font-bold text-[#2D2D2D]">Governance</p><p>Management approvals remain human-led; this dashboard is for oversight and does not approve quotations, payments or staff access.</p></div>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-[#E7E1E1] bg-white p-5">
          <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wider text-[#BB0D15]">Business activity</p><h2 className="mt-1 text-lg font-extrabold text-[#2D2D2D]">Recent updates</h2></div><span className="text-xs text-[#777]">Most recent records first</span></div>
          {overview?.recentUpdates.length ? <div className="mt-4 divide-y divide-[#EEECEC]">{overview.recentUpdates.map((item,index)=><div key={item.area+'-'+item.at+'-'+index} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="font-semibold text-[#2D2D2D]">{item.area}</p><p className="text-xs text-[#777]">{item.status}</p></div><time className="text-xs text-[#777]">{dateTime(item.at)}</time></div>)}</div> : <p className="mt-4 text-sm text-[#777]">No recent activity records available.</p>}
        </section>
      </>}

      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E4DEDE] pt-4 text-xs text-[#777]">
        <p>Founder view · Sensitive actions remain in the authorised operational portals.</p>
        <p>{overview ? `Last refreshed ${dateTime(overview.asOf)}` : 'Awaiting data'}</p>
      </footer>
    </div>
  </main>;
};
