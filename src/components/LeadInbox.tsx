import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, ClipboardList, Phone, Mail, MapPin } from 'lucide-react';
import { getApiUrl, getAuthHeaders } from '../services/apiConfig';

type StatusNotification = {
  notification_id: string;
  previous_status: string;
  new_status: string;
  actor_label: string | null;
  delivery_status: string;
  attempts: number;
  last_error: string | null;
  triggered_at: string;
  sent_at: string | null;
  updated_at: string;
};
type Lead = {
  lead_ref: string;
  customer_name: string;
  customer_phone: string;
  customer_email: string | null;
  requested_service: string;
  customer_request: string;
  county: string;
  town: string;
  follow_up_status: string;
  email_notification_status: string;
  email_notification_error: string | null;
  created_at: string;
  statusNotifications?: StatusNotification[];
};

export const LeadInbox: React.FC = () => {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retryingLead, setRetryingLead] = useState<string | null>(null);
  const [retryingNotification, setRetryingNotification] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch(getApiUrl('/api/operations/leads'), {
        credentials: 'include',
        headers: await getAuthHeaders()
      });
      const result = await response.json() as { success?: boolean; leads?: Lead[]; error?: string };
      if (!response.ok || !result.success) throw new Error(result.error || 'Could not load enquiries.');
      setLeads(result.leads || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load enquiries.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const updateStatus = async (leadRef: string, followUpStatus: string) => {
    setError('');
    try {
      const response = await fetch(getApiUrl(`/api/operations/leads/${encodeURIComponent(leadRef)}`), {
        method: 'PATCH',
        credentials: 'include',
        headers: { ...(await getAuthHeaders()), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          followUpStatus,
          idempotencyKey: typeof crypto !== 'undefined' && 'randomUUID' in crypto
            ? crypto.randomUUID()
            : `lead-status-${leadRef}-${Date.now()}-${Math.random().toString(16).slice(2)}`
        })
      });
      const result = await response.json() as { success?: boolean; error?: string };
      if (!response.ok || !result.success) throw new Error(result.error || 'Could not update enquiry status.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update enquiry status.');
    }
  };

  const retryEmail = async (leadRef: string) => {
    setRetryingLead(leadRef);
    setError('');
    try {
      const response = await fetch(getApiUrl(`/api/operations/leads/${encodeURIComponent(leadRef)}/notify`), {
        method: 'POST',
        credentials: 'include',
        headers: await getAuthHeaders()
      });
      const result = await response.json() as { success?: boolean; status?: string; error?: string };
      if (!response.ok || !result.success) throw new Error(result.error || 'Email notification could not be sent.');
      setLeads((current) => current.map((lead) => lead.lead_ref === leadRef ? { ...lead, email_notification_status: 'sent' } : lead));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Email notification could not be sent.');
    } finally {
      setRetryingLead(null);
    }
  };

  const retryStatusNotification = async (leadRef: string, notificationId: string) => {
    const key = `${leadRef}:${notificationId}`;
    setRetryingNotification(key);
    setError('');
    try {
      const response = await fetch(getApiUrl(`/api/operations/leads/${encodeURIComponent(leadRef)}/status-notifications/${encodeURIComponent(notificationId)}/retry`), {
        method: 'POST',
        credentials: 'include',
        headers: await getAuthHeaders()
      });
      const result = await response.json() as { success?: boolean; status?: string; error?: string };
      if (!response.ok || !result.success) throw new Error(result.error || 'Status email could not be retried.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status email could not be retried.');
    } finally {
      setRetryingNotification(null);
    }
  };

  return (
    <section className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-extrabold text-[#1E1B1C]">Website enquiries</h2>
          <p className="mt-1 text-sm text-[#6c6263]">New requests submitted through the guided customer journey. A request is not yet a booked survey or approved quote.</p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#e8e2e2] px-4 py-2.5 text-sm font-bold text-[#332d2e] disabled:opacity-50">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {loading ? <p className="text-sm text-[#6c6263]">Loading enquiries…</p> : leads.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#ded8d8] bg-white p-10 text-center">
          <ClipboardList className="mx-auto h-9 w-9 text-[#a79c9d]" />
          <h3 className="mt-3 font-bold text-[#332d2e]">No website enquiries yet</h3>
          <p className="mt-1 text-sm text-[#817678]">New submissions will appear here once the public enquiry migration is applied.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {leads.map((lead) => (
            <article key={lead.lead_ref} className="rounded-2xl border border-[#e8e2e2] bg-white p-4 sm:p-5">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="font-mono text-xs font-bold text-[#C01E25]">{lead.lead_ref}</p>
                  <h3 className="mt-1 text-base font-extrabold text-[#1E1B1C]">{lead.customer_name}</h3>
                  <p className="mt-1 text-sm font-semibold text-[#554b4c]">{lead.requested_service}</p>
                </div>
                <div className="flex flex-wrap gap-2 text-xs">
                  <label className="sr-only" htmlFor={`lead-status-${lead.lead_ref}`}>Follow-up status for {lead.lead_ref}</label>
                  <select id={`lead-status-${lead.lead_ref}`} value={lead.follow_up_status}
                    onChange={(event) => void updateStatus(lead.lead_ref, event.target.value)}
                    className="rounded-full border border-[#e8e2e2] bg-white px-3 py-1 text-xs font-bold text-[#554b4c]">
                    {['New', 'Contacted', 'Survey Requested', 'Survey Booked', 'Survey Completed', 'Quote Prepared', 'Converted', 'Closed'].map((status) => <option key={status} value={status}>{status}</option>)}
                  </select>
                  <span className={`rounded-full px-3 py-1 font-semibold ${lead.email_notification_status === 'sent' ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800'}`}>
                    Email: {lead.email_notification_status.replaceAll('_', ' ')}
                  </span>
                  {lead.email_notification_error && <span className="basis-full text-xs text-amber-800">Notification detail: {lead.email_notification_error}</span>}
                  {lead.email_notification_status !== 'sent' && (
                    <button type="button" disabled={retryingLead === lead.lead_ref} onClick={() => void retryEmail(lead.lead_ref)}
                      className="rounded-full border border-[#e8e2e2] px-3 py-1 font-semibold text-[#554b4c] disabled:opacity-50">
                      {retryingLead === lead.lead_ref ? 'Sending…' : 'Retry email'}
                    </button>
                  )}
                </div>
              </div>
              <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-[#554b4c]">{lead.customer_request}</p>
              {!!lead.statusNotifications?.length && (
                <div className="mt-4 rounded-xl border border-[#eee7e7] bg-[#fcfbfb] p-3">
                  <h4 className="text-xs font-extrabold uppercase tracking-wide text-[#554b4c]">Status email history</h4>
                  <div className="mt-2 space-y-2">
                    {lead.statusNotifications.map((notification) => {
                      const retryKey = `${lead.lead_ref}:${notification.notification_id}`;
                      const canRetry = ['failed', 'pending_configuration'].includes(notification.delivery_status)
                        || (notification.delivery_status === 'pending' && Date.now() - new Date(notification.updated_at).getTime() >= 10 * 60 * 1000);
                      return (
                        <div key={notification.notification_id} className="flex flex-col gap-2 border-t border-[#eee7e7] pt-2 text-xs sm:flex-row sm:items-start sm:justify-between">
                          <div>
                            <p className="font-semibold text-[#332d2e]">{notification.previous_status} → {notification.new_status}</p>
                            <p className="mt-0.5 text-[#6c6263]">{new Date(notification.triggered_at).toLocaleString()} · {notification.delivery_status.replaceAll('_', ' ')} · {notification.attempts} attempt(s)</p>
                            {notification.actor_label && <p className="mt-0.5 text-[#817678]">Updated by: {notification.actor_label}</p>}
                            {notification.last_error && <p className="mt-1 text-amber-800">{notification.last_error}</p>}
                          </div>
                          {canRetry && (
                            <button type="button" disabled={retryingNotification === retryKey}
                              onClick={() => void retryStatusNotification(lead.lead_ref, notification.notification_id)}
                              className="self-start rounded-full border border-[#e8e2e2] px-3 py-1 font-semibold text-[#554b4c] disabled:opacity-50">
                              {retryingNotification === retryKey ? 'Retrying…' : 'Retry status email'}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
              <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 border-t border-[#f0ebeb] pt-3 text-xs text-[#6c6263]">
                <a className="inline-flex items-center gap-1.5 font-semibold hover:text-[#C01E25]" href={`tel:${lead.customer_phone}`}><Phone className="h-3.5 w-3.5" />{lead.customer_phone}</a>
                {lead.customer_email && <a className="inline-flex items-center gap-1.5 hover:text-[#C01E25]" href={`mailto:${lead.customer_email}`}><Mail className="h-3.5 w-3.5" />{lead.customer_email}</a>}
                <span className="inline-flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5" />{lead.town}, {lead.county}</span>
                <span>{new Date(lead.created_at).toLocaleString()}</span>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
};
