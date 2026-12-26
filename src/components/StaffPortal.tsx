import React, { useEffect, useState } from 'react';
import { getCurrentSignInMethods, updateCurrentAccountPassword } from '../services/authService';
import { getApiUrl, getAuthHeaders } from '../services/apiConfig';

type Identity = { email: string | null; role: string | null; platformAdmin: boolean; tenantId: string | null };
interface Props { onSignOut: () => void }
const STAFF_ROLES = new Set(['OWNER','SALES','OPERATIONS','FINANCE','DISPATCH','ADMIN','EXECUTIVE']);

const areas: Array<[string,string,string,string]> = [
  ['Website enquiries','Review customer requests and manage the follow-up pipeline.','enquiries.view','SALES · OPERATIONS · EXECUTIVE'],
  ['Customer records','Access customer information required for authorised work.','customers.view','SALES · OPERATIONS'],
  ['Quotations','Prepare and review quotations within your approval authority.','quotes.view','SALES · OPERATIONS · FINANCE · EXECUTIVE'],
  ['Project delivery','Coordinate surveys, procurement and project execution.','projects.view','OPERATIONS · FINANCE · EXECUTIVE'],
  ['Assigned jobs','View assigned work orders and coordinate technician schedules.','jobs.view_assigned','DISPATCH'],
  ['Finance and payments','Review costs, invoices, receipts and reconciliations.','payments.view','FINANCE · OWNER'],
  ['Technician network','Review and coordinate vetted specialist contractors.','technicians.view','OPERATIONS · ADMIN'],
  ['Team access and audit','Manage staff invitations, roles and access activity.','team.invite','OWNER · ADMIN']
];

export const StaffPortal: React.FC<Props> = ({ onSignOut }) => {
  const [identity,setIdentity] = useState<Identity|null>(null);
  const [workspaceRole,setWorkspaceRole] = useState('');
  const [permissions,setPermissions] = useState<string[]>([]);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  const [accountOpen,setAccountOpen] = useState(false);
  const [currentPassword,setCurrentPassword] = useState('');
  const [newPassword,setNewPassword] = useState('');
  const [accountMessage,setAccountMessage] = useState('');
  const [accountBusy,setAccountBusy] = useState(false);
  const [inviteEmail,setInviteEmail] = useState('');
  const [inviteRole,setInviteRole] = useState('OPERATIONS');
  const [inviteBusy,setInviteBusy] = useState(false);
  const [inviteMessage,setInviteMessage] = useState('');
  const [inviteLink,setInviteLink] = useState('');
  const [activeArea,setActiveArea] = useState<string>('');
  const [workspaceSearch,setWorkspaceSearch] = useState('');
  const [liveSummary,setLiveSummary] = useState<Record<string, any> | null>(null);
  const [liveEnquiries,setLiveEnquiries] = useState<Array<Record<string, any>>>([]);
  const [enquiryError,setEnquiryError] = useState('');
  const [enquiryBusy,setEnquiryBusy] = useState(false);
  const [workspaceData,setWorkspaceData] = useState<Record<string, any[]> | null>(null);
  const [workspaceDataError,setWorkspaceDataError] = useState('');
  const [workspaceDataLoading,setWorkspaceDataLoading] = useState(false);
  const [customerDraft,setCustomerDraft] = useState({purchaserName:'',purchaserPhone:'',purchaserEmail:'',installationLocation:''});
  const [customerSaving,setCustomerSaving] = useState(false);
  const [customerMessage,setCustomerMessage] = useState('');
  const [financeRecords,setFinanceRecords] = useState<{invoices:any[];payments:any[]}>({invoices:[],payments:[]});
  const signInMethods = getCurrentSignInMethods();
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const response = await fetch(getApiUrl('/api/auth/me'), { credentials:'include', headers:await getAuthHeaders() });
        const data = await response.json() as {success?:boolean;authenticated?:boolean;email?:string|null;role?:string|null;tenantId?:string|null;platformAdmin?:boolean;error?:string};
        if (!response.ok || !data.success || !data.authenticated) throw new Error(data.error || 'Your staff session could not be verified. Sign in again.');
        const role = String(data.role || '').toUpperCase();
        if (!data.platformAdmin && !STAFF_ROLES.has(role)) throw new Error('This account does not have an authorized HYNOVA staff role.');
        const permissionResponse = await fetch(getApiUrl('/api/staff/permissions'), { credentials:'include', headers:await getAuthHeaders() });
        const permissionData = await permissionResponse.json() as {success?:boolean;role?:string;permissions?:string[]};
        if (!permissionResponse.ok || !permissionData.success) throw new Error('Your workspace permissions could not be verified.');
        if (active) {
          setIdentity({email:data.email || null,role:data.platformAdmin?'PLATFORM ADMIN':role,platformAdmin:Boolean(data.platformAdmin),tenantId:data.tenantId || null});
          setWorkspaceRole(permissionData.role || role);
          setPermissions(Array.isArray(permissionData.permissions) ? permissionData.permissions : []);
        }
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : 'Staff access could not be verified.');
      } finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  },[]);
  useEffect(() => {
    if (!identity) return;
    let active = true;
    (async () => {
      try {
        const headers = await getAuthHeaders();
        const summaryResponse = await fetch(getApiUrl('/api/staff/workspace/summary'), { credentials:'include', headers });
        const summaryData = await summaryResponse.json() as {success?:boolean;summary?:Record<string,any>;error?:string};
        if (!summaryResponse.ok || !summaryData.success) throw new Error(summaryData.error || 'Live counts could not be loaded.');
        if (active) setLiveSummary(summaryData.summary || {});
        if (['OWNER','ADMIN','SALES','OPERATIONS','EXECUTIVE'].includes(identity.role || '')) {
          const listResponse = await fetch(getApiUrl('/api/staff/enquiries'), { credentials:'include', headers });
          const listData = await listResponse.json() as {success?:boolean;enquiries?:Array<Record<string,any>>;error?:string};
          if (!listResponse.ok || !listData.success) throw new Error(listData.error || 'Enquiries could not be loaded.');
          if (active) setLiveEnquiries(listData.enquiries || []);
        }
      } catch (e) { if (active) setEnquiryError(e instanceof Error ? e.message : 'Workspace data could not be loaded.'); }
    })();
    return () => { active = false; };
  }, [identity]);
  useEffect(() => {
    if (!identity || !activeArea) { setWorkspaceData(null); setWorkspaceDataError(''); return; }
    let active = true;
    setWorkspaceDataLoading(true); setWorkspaceDataError('');
    (async () => {
      try {
        const response = await fetch(getApiUrl('/api/sheets/worksheets'), { credentials:'include', headers:await getAuthHeaders() });
        const data = await response.json() as {success?:boolean;data?:Record<string,any[]>;error?:string};
        if (!response.ok || !data.success) throw new Error(data.error || 'Workspace records could not be loaded.');
        if (active) setWorkspaceData(data.data || {});
        if (activeArea === 'Finance and payments') {
          const financeResponse = await fetch(getApiUrl('/api/staff/workspace/finance'), { credentials:'include', headers:await getAuthHeaders() });
          const financeData = await financeResponse.json() as {success?:boolean;invoices?:any[];payments?:any[];error?:string};
          if (!financeResponse.ok || !financeData.success) throw new Error(financeData.error || 'Finance records could not be loaded.');
          if (active) setFinanceRecords({invoices:financeData.invoices || [],payments:financeData.payments || []});
        }
      } catch (e) {
        if (active) setWorkspaceDataError(e instanceof Error ? e.message : 'Workspace records could not be loaded.');
      } finally { if (active) setWorkspaceDataLoading(false); }
    })();
    return () => { active = false; };
  }, [identity,activeArea]);
  const createCustomer = async (event:React.FormEvent) => {
    event.preventDefault(); setCustomerSaving(true); setCustomerMessage('');
    try {
      const response = await fetch(getApiUrl('/api/sheets/customer/register'), {
        method:'POST', credentials:'include', headers:await getAuthHeaders(),
        body:JSON.stringify(customerDraft)
      });
      const data = await response.json() as {success?:boolean;customer?:Record<string,any>;error?:string};
      if (!response.ok || !data.success) throw new Error(data.error || 'Customer record could not be created.');
      setCustomerDraft({purchaserName:'',purchaserPhone:'',purchaserEmail:'',installationLocation:''});
      setCustomerMessage('Customer record created successfully.');
      const refresh = await fetch(getApiUrl('/api/sheets/worksheets'),{credentials:'include',headers:await getAuthHeaders()});
      const refreshed = await refresh.json() as {success?:boolean;data?:Record<string,any[]>};
      if (refresh.ok && refreshed.success) setWorkspaceData(refreshed.data || {});
      const summary = await fetch(getApiUrl('/api/staff/workspace/summary'),{credentials:'include',headers:await getAuthHeaders()});
      const summaryData = await summary.json() as {summary?:Record<string,any>};
      if (summary.ok) setLiveSummary(summaryData.summary || {});
    } catch(e) { setCustomerMessage(e instanceof Error ? e.message : 'Customer record could not be created.'); }
    finally { setCustomerSaving(false); }
  };
  const updateEnquiry = async (leadRef:string, status:string) => {
    setEnquiryBusy(true); setEnquiryError('');
    try {
      const response = await fetch(getApiUrl('/api/staff/enquiries/' + encodeURIComponent(leadRef)), { method:'PATCH', credentials:'include', headers:await getAuthHeaders(), body:JSON.stringify({status}) });
      const data = await response.json() as {success?:boolean;error?:string};
      if (!response.ok || !data.success) throw new Error(data.error || 'Enquiry update failed.');
      setLiveEnquiries(items => items.map(item => item.lead_ref === leadRef ? {...item,follow_up_status:status} : item));
    } catch(e) { setEnquiryError(e instanceof Error ? e.message : 'Enquiry update failed.'); }
    finally { setEnquiryBusy(false); }
  };
  const convertEnquiry = async (leadRef:string) => {
    setEnquiryBusy(true); setEnquiryError('');
    try {
      const response = await fetch(getApiUrl('/api/staff/enquiries/' + encodeURIComponent(leadRef) + '/convert'), { method:'POST', credentials:'include', headers:await getAuthHeaders(), body:JSON.stringify({}) });
      const data = await response.json() as {success?:boolean;error?:string;customerId?:string};
      if (!response.ok || !data.success) throw new Error(data.error || 'Customer conversion failed.');
      setLiveEnquiries(items => items.map(item => item.lead_ref === leadRef ? {...item,follow_up_status:'Converted',converted_customer_id:data.customerId} : item));
      const headers = await getAuthHeaders();
      const [summaryResponse,listResponse] = await Promise.all([fetch(getApiUrl('/api/staff/workspace/summary'),{credentials:'include',headers}),fetch(getApiUrl('/api/staff/enquiries'),{credentials:'include',headers})]);
      const summaryData = await summaryResponse.json() as {summary?:Record<string,any>};
      const listData = await listResponse.json() as {enquiries?:Array<Record<string,any>>};
      if (summaryResponse.ok) setLiveSummary(summaryData.summary || {});
      if (listResponse.ok) setLiveEnquiries(listData.enquiries || []);
    } catch(e) { setEnquiryError(e instanceof Error ? e.message : 'Customer conversion failed.'); }
    finally { setEnquiryBusy(false); }
  };
  const sendInvite = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!identity?.tenantId || !['ADMIN','OWNER'].includes(identity.role || '') && !identity.platformAdmin) {
      setInviteMessage('Only an organization administrator can invite staff.');
      return;
    }
    setInviteBusy(true); setInviteMessage(''); setInviteLink('');
    try {
      const response = await fetch(getApiUrl('/api/organizations/' + encodeURIComponent(identity.tenantId) + '/invites'), {
        method:'POST', credentials:'include',
        headers: await getAuthHeaders(),
        body: JSON.stringify({email:inviteEmail.trim().toLowerCase(),role:inviteRole})
      });
      const data = await response.json() as {success?:boolean;error?:string;emailSent?:boolean;expiresAt?:number};
      if (!response.ok || !data.success || !data.emailSent) throw new Error(data.error || 'Invitation could not be emailed.');
      setInviteLink('sent');
      setInviteMessage('Invitation emailed successfully to ' + inviteEmail.trim().toLowerCase() + '. It expires in 24 hours.');
      setInviteEmail('');
    } catch (e) { setInviteMessage(e instanceof Error ? e.message : 'Invitation could not be created.'); }
    finally { setInviteBusy(false); }
  };
  const savePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    setAccountBusy(true);
    setAccountMessage('');
    try {
      await updateCurrentAccountPassword(currentPassword, newPassword);
      setAccountMessage(signInMethods.includes('password')
        ? 'Password updated successfully.'
        : 'Email and password sign-in has been added to this account.');
      setCurrentPassword('');
      setNewPassword('');
    } catch (e) {
      setAccountMessage(e instanceof Error ? e.message : 'Account sign-in settings could not be updated.');
    } finally { setAccountBusy(false); }
  };
  return <main className="min-h-screen bg-[#F7F7F7] px-4 py-6 sm:px-8 sm:py-10">
    <div className="mx-auto max-w-6xl space-y-7">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-[#2D2D2D] p-7 text-white">
        <div><p className="text-xs font-bold tracking-[0.22em] text-[#E6A4A7]">HYNOVA ENTERPRISES · INTERNAL</p><h1 className="mt-2 text-3xl font-black">Staff Operations Portal</h1><p className="mt-2 text-sm text-white/75">Customer requests, technical delivery and operational coordination.</p></div>
        <div className="flex gap-2"><button onClick={() => setAccountOpen((v) => !v)} className="min-h-12 rounded-xl border border-white/50 px-4 py-3 text-base font-bold hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">Account settings</button><button onClick={onSignOut} className="rounded-xl border border-white/30 px-4 py-2 text-sm font-bold hover:bg-white/10">Sign out</button></div>
      </header>
      {loading ? <section className="rounded-2xl border bg-white p-6 text-sm">Verifying staff session…</section> : error ? <section className="rounded-2xl border border-red-200 bg-white p-6"><h2 className="font-extrabold text-red-800">Staff access not confirmed</h2><p className="mt-2 text-sm text-[#5C4D50]">{error}</p><button onClick={onSignOut} className="mt-4 rounded-xl bg-[#BB0D15] px-4 py-2 text-sm font-bold text-white">Return to sign in</button></section> : identity ? <>
        {accountOpen && <section className="rounded-2xl border border-[#E7E1E1] bg-white p-5 space-y-3"><div><h2 className="font-extrabold text-[#2D2D2D]">Account sign-in settings</h2><p className="mt-1 text-sm text-[#5C4D50]">Manage how you sign in. Your account role and access cannot be changed here.</p></div><p className="text-sm">Linked sign-in methods: <strong>{signInMethods.map((method) => method === 'password' ? 'Email and password' : method === 'google.com' ? 'Google' : method).join(', ') || 'Not available'}</strong></p><form onSubmit={savePassword} className="max-w-xl space-y-3"><label className="block text-sm font-semibold">Current password <span className="font-normal text-[#777]">(required only when changing an existing password)</span><input type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border p-3 text-base" /></label><label className="block text-sm font-semibold">New password<input required minLength={12} type="password" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="At least 12 characters" className="mt-1 w-full rounded-xl border p-3" /></label><button disabled={accountBusy || newPassword.length < 12} className="rounded-xl bg-[#BB0D15] px-4 py-3 text-sm font-bold text-white disabled:opacity-50">{accountBusy ? 'Updating…' : signInMethods.includes('password') ? 'Update password' : 'Add email and password sign-in'}</button></form>{accountMessage && <p role="status" className="text-sm text-[#5C4D50]">{accountMessage}</p>}</section>}
        {(['ADMIN','OWNER'].includes(identity.role || '') || identity.platformAdmin) && <section className="rounded-2xl border border-[#E7E1E1] bg-white p-5 space-y-4">
          <div><p className="text-xs font-bold uppercase tracking-wider text-[#BB0D15]">Team access</p><h2 className="mt-1 text-xl font-extrabold text-[#2D2D2D]">Invite a staff member</h2><p className="mt-1 text-sm text-[#5C4D50]">Create a single-use invitation for an authorised HYNOVA role. Invitations expire after 24 hours.</p></div>
          <form onSubmit={sendInvite} className="grid gap-3 sm:grid-cols-[1fr_190px_auto] sm:items-end">
            <label className="block text-sm font-semibold">Work email<input required type="email" value={inviteEmail} onChange={e=>setInviteEmail(e.target.value)} placeholder="colleague@hynovaenterprises.com" className="mt-2 min-h-12 w-full rounded-xl border border-[#D5D5D5] p-3 text-base font-normal"/></label>
            <label className="block text-sm font-semibold">Access role<select value={inviteRole} onChange={e=>setInviteRole(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[#D5D5D5] bg-white p-3 text-base"><option value="OPERATIONS">Operations</option><option value="DISPATCH">Dispatch</option><option value="FINANCE">Finance</option><option value="EXECUTIVE">Executive</option><option value="SALES">Sales</option><option value="ADMIN">Administrator</option></select></label>
            <button disabled={inviteBusy || !inviteEmail.trim()} className="rounded-xl bg-[#BB0D15] px-5 py-3 text-sm font-bold text-white disabled:opacity-50">{inviteBusy?'Creating…':'Create invitation'}</button>
          </form>
          {inviteMessage && <p role="status" className="text-sm text-[#5C4D50]">{inviteMessage}</p>}
          {inviteLink === 'sent' && <div className="rounded-xl border border-[#B7DCC3] bg-[#EAF5EE] p-3 text-sm font-semibold text-[#23633B]">Invitation email sent. The staff member can use the Accept invitation button in the email to activate access.</div>}
        </section>}
        <section className="rounded-2xl border border-[#E7E1E1] bg-white p-5"><p className="text-xs font-bold uppercase tracking-wider text-[#777]">Verified staff session</p><p className="mt-2 font-bold text-[#2D2D2D]">{identity.email || 'Authorized staff member'}</p><p className="mt-1 text-sm text-[#5C4D50]">Access role: <strong>{identity.role}</strong></p><span className="mt-3 inline-block rounded-full bg-[#EAF5EE] px-3 py-1 text-xs font-bold text-[#23633B]">Server verified</span></section>
        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-xl font-extrabold text-[#2D2D2D]">{workspaceRole || 'Staff'} workspace</h2><p className="mt-1 text-sm text-[#5C4D50]">Choose a work area to open its workspace. Access is checked by the server.</p></div><label className="w-full sm:max-w-xs"><span className="sr-only">Find a workspace</span><input value={workspaceSearch} onChange={e=>setWorkspaceSearch(e.target.value)} placeholder="Find a workspace…" className="min-h-11 w-full rounded-xl border border-[#D5D5D5] bg-white px-4 py-2 text-base"/></label></div>
          <div className="grid gap-4 sm:grid-cols-2">{areas.filter(([, , permission]) => permissions.includes(permission)).filter(([title,description]) => (title+' '+description).toLowerCase().includes(workspaceSearch.toLowerCase())).map(([title,description,permission,access])=><button type="button" key={title} onClick={()=>setActiveArea(title)} aria-pressed={activeArea===title} className={`group rounded-2xl border bg-white p-5 text-left transition hover:-translate-y-0.5 hover:border-[#BB0D15] hover:shadow-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#BB0D15] ${activeArea===title?'border-[#BB0D15] ring-2 ring-[#BB0D15]/15':'border-[#E7E1E1]'}`}><div className="flex items-start justify-between gap-3"><h3 className="font-extrabold text-[#2D2D2D]">{title}</h3><span className="rounded-full bg-[#EAF5EE] px-2.5 py-1 text-[10px] font-bold text-[#23633B]">Access enabled</span></div><p className="mt-2 text-sm leading-6 text-[#5C4D50]">{description}</p><div className="mt-5 flex items-center justify-between gap-3"><p className="text-[10px] font-bold uppercase tracking-wide text-[#8C8C8C]">Permission: {permission}</p><span className="inline-flex items-center gap-1 text-sm font-bold text-[#BB0D15]">{activeArea===title?'Selected':'Open workspace'} <span aria-hidden="true">→</span></span></div></button>)}</div>
          {permissions.length===0 && <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">No workspace permissions were returned. Contact an administrator.</p>}
          {permissions.length>0 && areas.filter(([, , permission]) => permissions.includes(permission)).filter(([title,description]) => (title+' '+description).toLowerCase().includes(workspaceSearch.toLowerCase())).length===0 && <p className="rounded-xl border border-[#E7E1E1] bg-white p-5 text-sm text-[#5C4D50]">No workspaces match that search. Try another term.</p>}
          {activeArea && permissions.includes(areas.find(a=>a[0]===activeArea)?.[2] || '') && <section aria-live="polite" className="overflow-hidden rounded-2xl border border-[#E7E1E1] bg-white shadow-sm"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EEE] bg-[#FBF8F8] p-5"><div><p className="text-xs font-bold uppercase tracking-wider text-[#BB0D15]">Workspace opened</p><h3 className="mt-1 text-lg font-extrabold text-[#2D2D2D]">{activeArea}</h3></div><button type="button" onClick={()=>setActiveArea('')} className="rounded-lg border border-[#D5D5D5] px-3 py-2 text-sm font-bold text-[#2D2D2D] hover:bg-white">Close workspace</button></div><div className="grid gap-4 p-5 sm:grid-cols-[1fr_auto] sm:items-center"><div><p className="text-sm leading-6 text-[#5C4D50]">{areas.find(a=>a[0]===activeArea)?.[1]}</p><p className="mt-2 text-xs text-[#777]">Your workspace is connected to the shared HYNOVA database. Records and available actions below are limited by your verified role permissions.</p></div><span className="inline-flex w-fit items-center gap-2 rounded-full bg-[#EAF5EE] px-3 py-2 text-xs font-bold text-[#23633B]"><span className="h-2 w-2 rounded-full bg-[#2D8A52]"></span>Permission verified</span></div></section>}
        </section>
        {activeArea==='Customer records' && permissions.includes('customers.view') && <section className="rounded-2xl border border-[#E7E1E1] bg-white p-5 space-y-4">
          <div><h3 className="font-extrabold text-[#2D2D2D]">Customer records</h3><p className="text-sm text-[#777]">Shared customer profiles created from verified enquiries or by authorised staff.</p></div>
          {permissions.includes('customers.manage') && <form onSubmit={createCustomer} className="grid gap-3 rounded-xl bg-[#FBF8F8] p-4 sm:grid-cols-2">
            <label className="text-xs font-semibold">Customer name<input required value={customerDraft.purchaserName} onChange={e=>setCustomerDraft(v=>({...v,purchaserName:e.target.value}))} className="mt-1 min-h-11 w-full rounded-lg border bg-white px-3 text-sm"/></label>
            <label className="text-xs font-semibold">Phone number<input required value={customerDraft.purchaserPhone} onChange={e=>setCustomerDraft(v=>({...v,purchaserPhone:e.target.value}))} className="mt-1 min-h-11 w-full rounded-lg border bg-white px-3 text-sm"/></label>
            <label className="text-xs font-semibold">Email<input type="email" value={customerDraft.purchaserEmail} onChange={e=>setCustomerDraft(v=>({...v,purchaserEmail:e.target.value}))} className="mt-1 min-h-11 w-full rounded-lg border bg-white px-3 text-sm"/></label>
            <label className="text-xs font-semibold">Installation location<input value={customerDraft.installationLocation} onChange={e=>setCustomerDraft(v=>({...v,installationLocation:e.target.value}))} className="mt-1 min-h-11 w-full rounded-lg border bg-white px-3 text-sm"/></label>
            <button disabled={customerSaving} className="min-h-11 rounded-lg bg-[#BB0D15] px-4 py-2 text-sm font-bold text-white disabled:opacity-50 sm:col-span-2">{customerSaving?'Saving…':'Create customer record'}</button>
            {customerMessage && <p role="status" className="text-sm text-[#5C4D50] sm:col-span-2">{customerMessage}</p>}
          </form>}
          {workspaceDataLoading && <p className="text-sm text-[#777]">Loading customer records…</p>}
          {workspaceDataError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{workspaceDataError}</p>}
          {(workspaceData?.customers || []).length===0 && !workspaceDataLoading && <p className="rounded-xl bg-[#F7F7F7] p-4 text-sm text-[#777]">No customer records yet. Convert an enquiry or create a customer record above if your role permits it.</p>}
          {(workspaceData?.customers || []).map((item:any)=><article key={item.customerId || item.id || JSON.stringify(item)} className="rounded-xl border border-[#E7E1E1] p-4"><p className="font-bold">{item.purchaserName || item.customerName || 'Customer'}</p><p className="mt-1 text-sm text-[#555]">{item.purchaserPhone || ''} {item.purchaserEmail || ''}</p><p className="text-xs text-[#777]">{item.installationLocation || item.town || item.county || ''}</p><p className="mt-2 text-xs text-[#777]">Reference: {item.customerId || item.id || '—'} · Created: {item.createdDate || item.createdAt || '—'}</p></article>)}
        </section>}
        {activeArea==='Quotations' && permissions.includes('quotes.view') && <section className="rounded-2xl border border-[#E7E1E1] bg-white p-5 space-y-3">
          <div><h3 className="font-extrabold">Quotations</h3><p className="text-sm text-[#777]">Shared quotation records. Cost and margin details are only returned to roles authorised to see them.</p></div>
          {workspaceDataLoading && <p className="text-sm text-[#777]">Loading quotations…</p>}
          {(workspaceData?.quotes || []).length===0 && !workspaceDataLoading && <p className="rounded-xl bg-[#F7F7F7] p-4 text-sm text-[#777]">No quotations have been created yet. Quote preparation and approval actions will be enabled with the validated BOM and management-approval workflow.</p>}
          {(workspaceData?.quotes || []).map((item:any)=><article key={item.quoteRef || item.id || JSON.stringify(item)} className="rounded-xl border border-[#E7E1E1] p-4"><div className="flex flex-wrap justify-between gap-2"><p className="font-bold">{item.quoteRef || item.quote_ref || 'Quotation'}</p><span className="rounded-full bg-[#F7E7E8] px-3 py-1 text-xs font-bold">{item.status || 'Draft'}</span></div><p className="mt-1 text-sm">{item.purchaserName || item.customerName || ''}</p><p className="text-sm text-[#555]">{item.projectScope || item.project_scope || ''}</p>{Number.isFinite(Number(item.grandTotalKES)) && <p className="mt-2 font-bold">KES {Number(item.grandTotalKES).toLocaleString('en-KE')}</p>}</article>)}
        </section>}
        {activeArea==='Project delivery' && permissions.includes('projects.view') && <section className="rounded-2xl border border-[#E7E1E1] bg-white p-5 space-y-3">
          <h3 className="font-extrabold">Project delivery</h3><p className="text-sm text-[#777]">Surveys, jobs, maintenance and project coordination records visible to your role.</p>
          {workspaceDataLoading && <p className="text-sm text-[#777]">Loading project records…</p>}
          {['jobs','siteSurveys','maintenance','warranties','signoffs'].map(key=><div key={key}><h4 className="text-xs font-bold uppercase tracking-wide text-[#8C8C8C]">{key.replace(/([A-Z])/g,' $1')}</h4>{(workspaceData?.[key] || []).length===0?<p className="py-2 text-sm text-[#777]">No {key} records.</p>:(workspaceData?.[key] || []).map((item:any)=><article key={item.jobId || item.surveyId || item.id || JSON.stringify(item)} className="my-2 rounded-xl border border-[#E7E1E1] p-3"><p className="font-bold">{item.title || item.projectName || item.customerName || item.jobId || item.surveyId || 'Project record'}</p><p className="text-sm text-[#555]">{item.status || item.surveyStatus || item.lifecycleStatus || '—'} · {item.siteLocation || item.address || item.county || ''}</p></article>)}</div>)}
        </section>}
        {activeArea==='Assigned jobs' && permissions.includes('jobs.view_assigned') && <section className="rounded-2xl border border-[#E7E1E1] bg-white p-5 space-y-3">
          <h3 className="font-extrabold">Assigned jobs</h3><p className="text-sm text-[#777]">Only jobs assigned to your verified staff identity are returned by the server.</p>
          {workspaceDataLoading && <p className="text-sm text-[#777]">Loading assigned jobs…</p>}
          {(workspaceData?.jobs || []).length===0 && <p className="rounded-xl bg-[#F7F7F7] p-4 text-sm text-[#777]">No jobs are currently assigned to you.</p>}
          {(workspaceData?.jobs || []).map((item:any)=><article key={item.jobId || item.id || JSON.stringify(item)} className="rounded-xl border border-[#E7E1E1] p-4"><p className="font-bold">{item.title || item.jobTitle || item.jobId || 'Assigned job'}</p><p className="text-sm">{item.status || 'Awaiting update'}</p><p className="text-xs text-[#777]">{item.siteLocation || item.location || ''}</p></article>)}
        </section>}
        {activeArea==='Finance and payments' && permissions.includes('payments.view') && <section className="rounded-2xl border border-[#E7E1E1] bg-white p-5 space-y-3">
          <h3 className="font-extrabold">Finance and payments</h3><p className="text-sm text-[#777]">Payment and order records are restricted to Finance and Owner permissions. Sensitive costs remain hidden from other roles.</p>
          {workspaceDataLoading && <p className="text-sm text-[#777]">Loading finance records…</p>}
          {['invoices','payments'].map(key=><div key={key}><h4 className="text-xs font-bold uppercase tracking-wide text-[#8C8C8C]">{key}</h4>{(financeRecords as any)[key].length===0?<p className="py-2 text-sm text-[#777]">No {key} records.</p>:(financeRecords as any)[key].map((item:any)=><article key={item.invoice_id || item.payment_id} className="my-2 rounded-xl border border-[#E7E1E1] p-3"><p className="font-bold">{item.invoice_number || item.reference || item.payment_id}</p><p className="text-sm">{item.status} · KES {Number(item.amount_kes).toLocaleString('en-KE')}</p><p className="text-xs text-[#777]">{item.payment_type || item.quote_ref || ''} · {item.created_at || ''}</p></article>)}</div>)}
        </section>}
        {activeArea==='Technician network' && permissions.includes('technicians.view') && <section className="rounded-2xl border border-[#E7E1E1] bg-white p-5 space-y-3">
          <h3 className="font-extrabold">Vetted technician network</h3><p className="text-sm text-[#777]">Contractor profiles available to authorised Operations and Admin staff.</p>
          {workspaceDataLoading && <p className="text-sm text-[#777]">Loading technician records…</p>}
          {(workspaceData?.technicians || []).length===0 && <p className="rounded-xl bg-[#F7F7F7] p-4 text-sm text-[#777]">No vetted contractor profiles are currently recorded in this workspace.</p>}
          {(workspaceData?.technicians || []).map((item:any)=><article key={item.technicianId || item.id || JSON.stringify(item)} className="rounded-xl border border-[#E7E1E1] p-4"><p className="font-bold">{item.name || item.fullName || item.companyName || 'Contractor'}</p><p className="text-sm">{item.specialty || item.specialties?.join?.(', ') || ''}</p><p className="text-xs text-[#777]">{item.county || item.location || ''} · {item.status || 'Profile recorded'}</p></article>)}
        </section>}
        {activeArea==='Website enquiries' && <section className="rounded-2xl border border-[#E7E1E1] bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-extrabold text-[#2D2D2D]">Live website enquiries</h3><p className="text-sm text-[#777]">Real customer requests from the HYNOVA website.</p></div><span className="rounded-full bg-[#F7E7E8] px-3 py-1 text-sm font-bold">{liveEnquiries.length} records</span></div>
          {enquiryError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{enquiryError}</p>}
          {liveEnquiries.length===0 && <p className="rounded-xl bg-[#F7F7F7] p-4 text-sm text-[#777]">No enquiries are currently available.</p>}
          {liveEnquiries.map(item => <article key={item.lead_ref} className="rounded-xl border border-[#E7E1E1] p-4">
            <div className="flex flex-wrap justify-between gap-3"><div><p className="font-bold">{item.customer_name}</p><p className="text-xs text-[#777]">{item.lead_ref} · {item.requested_service}</p><p className="mt-1 text-sm">{item.customer_phone} · {item.customer_email}</p><p className="text-xs text-[#777]">{item.town}, {item.county}</p></div><span className="h-fit rounded-full bg-[#F7E7E8] px-3 py-1 text-xs font-bold">{item.follow_up_status}</span></div>
            <p className="mt-3 text-sm text-[#555]">{item.customer_request}</p>
            <div className="mt-3 flex flex-wrap items-end gap-2"><label className="text-xs font-semibold">Follow-up status<select disabled={enquiryBusy || item.follow_up_status==='Converted'} value={item.follow_up_status} onChange={e=>updateEnquiry(item.lead_ref,e.target.value)} className="mt-1 block min-h-11 rounded-lg border bg-white px-3 text-base">{['New','Contacted','Survey Requested','Survey Booked','Survey Completed','Quote Prepared','Closed'].map(status=><option key={status}>{status}</option>)}</select></label>
              {item.follow_up_status!=='Converted' ? <button disabled={enquiryBusy} onClick={()=>convertEnquiry(item.lead_ref)} className="min-h-11 rounded-lg bg-[#BB0D15] px-4 py-2 text-xs font-bold text-white disabled:opacity-50">Convert to customer</button> : <span className="text-xs font-bold text-[#23633B]">Customer record created: {item.converted_customer_id}</span>}</div>
          </article>)}
        </section>}
        <div className="grid gap-3 sm:grid-cols-3">{['enquiries','customers','quotes'].map(key=><div key={key} className="rounded-xl border bg-white p-4"><p className="text-xs uppercase text-[#777]">{key}</p><p className="mt-1 text-2xl font-black">{liveSummary?.[key]?.total ?? '—'}</p><p className="text-xs text-[#777]">Live database records</p></div>)}</div>
        <p className="text-xs text-[#777]">Counts and enquiry actions are loaded from shared HYNOVA records. Other modules will be connected to the same customer and project lifecycle in subsequent workflow releases.</p>
      </> : null}
    </div>
  </main>;
};
