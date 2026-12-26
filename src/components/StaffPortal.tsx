import React, { useEffect, useState } from 'react';
import { getCurrentSignInMethods, updateCurrentAccountPassword } from '../services/authService';
import { getApiUrl, getAuthHeaders } from '../services/apiConfig';

type Identity = { email: string | null; role: string | null; platformAdmin: boolean; tenantId: string | null };
interface Props { onSignOut: () => void }
const STAFF_ROLES = new Set(['OWNER','SALES','OPERATIONS','FINANCE','DISPATCH','ADMIN','EXECUTIVE']);

const areas = [
  ['Website enquiries','Review new customer requests and manage follow-up.','SALES · OPERATIONS'],
  ['Technician applications','Review applications, record decisions and manage onboarding.','OPERATIONS · ADMIN'],
  ['Projects and quotations','Coordinate surveys, quotations, approvals and delivery.','OPERATIONS · FINANCE'],
  ['Team access and audit','Review staff access and operational activity.','AUTHORIZED ADMIN']
];

export const StaffPortal: React.FC<Props> = ({ onSignOut }) => {
  const [identity,setIdentity] = useState<Identity|null>(null);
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
        if (active) setIdentity({email:data.email || null,role:data.platformAdmin?'PLATFORM ADMIN':role,platformAdmin:Boolean(data.platformAdmin),tenantId:data.tenantId || null});
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : 'Staff access could not be verified.');
      } finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  },[]);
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
      const data = await response.json() as {success?:boolean;error?:string;inviteToken?:string};
      if (!response.ok || !data.success || !data.inviteToken) throw new Error(data.error || 'Invitation could not be created.');
      const link = window.location.origin + '/?portal=staff&invite=' + encodeURIComponent(data.inviteToken);
      setInviteLink(link);
      setInviteMessage('Invitation created. Copy the secure link and send it to the staff member.');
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
  return <main className="min-h-[70vh] bg-[#F7F7F7] px-4 py-10 sm:px-8">
    <div className="mx-auto max-w-6xl space-y-7">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-[#2D2D2D] p-7 text-white">
        <div><p className="text-xs font-bold tracking-[0.22em] text-[#E6A4A7]">HYNOVA ENTERPRISES · INTERNAL</p><h1 className="mt-2 text-3xl font-black">Staff Operations Portal</h1><p className="mt-2 text-sm text-white/75">Customer requests, technical delivery and operational coordination.</p></div>
        <div className="flex gap-2"><button onClick={() => setAccountOpen((v) => !v)} className="rounded-xl border border-white/30 px-4 py-2 text-sm font-bold hover:bg-white/10">Account settings</button><button onClick={onSignOut} className="rounded-xl border border-white/30 px-4 py-2 text-sm font-bold hover:bg-white/10">Sign out</button></div>
      </header>
      {loading ? <section className="rounded-2xl border bg-white p-6 text-sm">Verifying staff session…</section> : error ? <section className="rounded-2xl border border-red-200 bg-white p-6"><h2 className="font-extrabold text-red-800">Staff access not confirmed</h2><p className="mt-2 text-sm text-[#5C4D50]">{error}</p><button onClick={onSignOut} className="mt-4 rounded-xl bg-[#BB0D15] px-4 py-2 text-sm font-bold text-white">Return to sign in</button></section> : identity ? <>
        {accountOpen && <section className="rounded-2xl border border-[#E7E1E1] bg-white p-5 space-y-3"><div><h2 className="font-extrabold text-[#2D2D2D]">Account sign-in settings</h2><p className="mt-1 text-sm text-[#5C4D50]">Manage how you sign in. Your account role and access cannot be changed here.</p></div><p className="text-sm">Linked sign-in methods: <strong>{signInMethods.map((method) => method === 'password' ? 'Email and password' : method === 'google.com' ? 'Google' : method).join(', ') || 'Not available'}</strong></p><form onSubmit={savePassword} className="max-w-xl space-y-3"><label className="block text-sm font-semibold">Current password <span className="font-normal text-[#777]">(required only when changing an existing password)</span><input type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className="mt-1 w-full rounded-xl border p-3" /></label><label className="block text-sm font-semibold">New password<input required minLength={12} type="password" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="At least 12 characters" className="mt-1 w-full rounded-xl border p-3" /></label><button disabled={accountBusy || newPassword.length < 12} className="rounded-xl bg-[#BB0D15] px-4 py-3 text-sm font-bold text-white disabled:opacity-50">{accountBusy ? 'Updating…' : signInMethods.includes('password') ? 'Update password' : 'Add email and password sign-in'}</button></form>{accountMessage && <p role="status" className="text-sm text-[#5C4D50]">{accountMessage}</p>}</section>}
        {(['ADMIN','OWNER'].includes(identity.role || '') || identity.platformAdmin) && <section className="rounded-2xl border border-[#E7E1E1] bg-white p-5 space-y-4">
          <div><p className="text-xs font-bold uppercase tracking-wider text-[#BB0D15]">Team access</p><h2 className="mt-1 text-xl font-extrabold text-[#2D2D2D]">Invite a staff member</h2><p className="mt-1 text-sm text-[#5C4D50]">Create a single-use invitation for an authorised HYNOVA role. Invitations expire after 24 hours.</p></div>
          <form onSubmit={sendInvite} className="grid gap-3 sm:grid-cols-[1fr_190px_auto] sm:items-end">
            <label className="block text-sm font-semibold">Work email<input required type="email" value={inviteEmail} onChange={e=>setInviteEmail(e.target.value)} placeholder="colleague@hynovaenterprises.com" className="mt-1 w-full rounded-xl border border-[#D5D5D5] p-3 font-normal"/></label>
            <label className="block text-sm font-semibold">Access role<select value={inviteRole} onChange={e=>setInviteRole(e.target.value)} className="mt-1 w-full rounded-xl border border-[#D5D5D5] bg-white p-3"><option value="OPERATIONS">Operations</option><option value="DISPATCH">Dispatch</option><option value="FINANCE">Finance</option><option value="EXECUTIVE">Executive</option><option value="SALES">Sales</option><option value="ADMIN">Administrator</option></select></label>
            <button disabled={inviteBusy || !inviteEmail.trim()} className="rounded-xl bg-[#BB0D15] px-5 py-3 text-sm font-bold text-white disabled:opacity-50">{inviteBusy?'Creating…':'Create invitation'}</button>
          </form>
          {inviteMessage && <p role="status" className="text-sm text-[#5C4D50]">{inviteMessage}</p>}
          {inviteLink && <div className="rounded-xl border border-[#D5D5D5] bg-[#F7F7F7] p-3"><p className="mb-2 text-xs font-bold text-[#2D2D2D]">Secure invitation link</p><p className="break-all text-xs text-[#5C4D50]">{inviteLink}</p><button type="button" onClick={()=>{void navigator.clipboard.writeText(inviteLink);setInviteMessage('Invitation link copied. Send it to the invited staff member.');}} className="mt-3 rounded-lg bg-[#2D2D2D] px-4 py-2 text-xs font-bold text-white">Copy invitation link</button></div>}
        </section>}
        <section className="rounded-2xl border border-[#E7E1E1] bg-white p-5"><p className="text-xs font-bold uppercase tracking-wider text-[#777]">Verified staff session</p><p className="mt-2 font-bold text-[#2D2D2D]">{identity.email || 'Authorized staff member'}</p><p className="mt-1 text-sm text-[#5C4D50]">Access role: <strong>{identity.role}</strong></p><span className="mt-3 inline-block rounded-full bg-[#EAF5EE] px-3 py-1 text-xs font-bold text-[#23633B]">Server verified</span></section>
        <section><h2 className="text-xl font-extrabold text-[#2D2D2D]">Operations workspace</h2><p className="mt-1 text-sm text-[#5C4D50]">Work areas will be enabled as their D1-backed workflows and role permissions pass testing.</p><div className="mt-4 grid gap-4 sm:grid-cols-2">{areas.map(([title,description,access])=><article key={title} className="rounded-2xl border border-[#E7E1E1] bg-white p-5"><div className="flex items-start justify-between gap-3"><h3 className="font-extrabold text-[#2D2D2D]">{title}</h3><span className="rounded-full bg-[#F1CFD0] px-2.5 py-1 text-[10px] font-bold text-[#67070C]">In development</span></div><p className="mt-2 text-sm leading-6 text-[#5C4D50]">{description}</p><p className="mt-4 text-[11px] font-bold uppercase tracking-wide text-[#8C8C8C]">Intended access: {access}</p></article>)}</div></section>
        <p className="text-xs text-[#777]">No customer or technician records are loaded by this portal shell. Each work area will enforce server-side permissions before reading or changing operational data.</p>
      </> : null}
    </div>
  </main>;
};
