import React, { useEffect, useState } from 'react';
import { 
  X, 
  User, 
  Wrench, 
  Store, 
  Building2, 
  ShieldCheck, 
  Lock, 
  CheckCircle2, 
  Sparkles,
  Phone,
  Mail,
  ArrowRight,
  Shield,
  KeyRound,
  FileCheck,
  Building,
  UploadCloud,
  ChevronLeft
} from 'lucide-react';
import { AppView, UserRole } from '../types';
import { googleSignIn, emailPasswordSignIn, createEmailPasswordAccount, sendStaffEmailVerification, sendStaffPasswordReset, sendStaffInvitationSignInLink, completeStaffInvitationSignInLink } from '../services/authService';
import { getApiUrl } from '../services/apiConfig';

interface PortalLoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectPortal: (view: AppView, role: UserRole) => void;
  currentRole?: UserRole;
}

export const PortalLoginModal: React.FC<PortalLoginModalProps> = ({
  isOpen,
  onClose,
  onSelectPortal,
}) => {
  // Main view: 'customer' or 'enterprise'
  const isStaffEntry = window.location.hostname.toLowerCase() === 'operations.hynovaenterprises.com' || new URLSearchParams(window.location.search).get('portal') === 'staff';
  const [gatewayView, setGatewayView] = useState<'customer' | 'enterprise'>(isStaffEntry ? 'enterprise' : 'customer');
  
  const [googleAuthError, setGoogleAuthError] = useState<string | null>(null);
  const [pendingGoogleIdToken, setPendingGoogleIdToken] = useState<string | null>(null);
  const [organizationMemberships, setOrganizationMemberships] = useState<Array<{
    tenant_id: string;
    name: string;
    tenant_type: string;
    role: string;
  }>>([]);
  const [selectedTenantId, setSelectedTenantId] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [invitationLinkSent, setInvitationLinkSent] = useState(false);
  const hasStaffInvite = Boolean(new URLSearchParams(window.location.search).get('invite'));
  const [staffAuthMode, setStaffAuthMode] = useState<'login' | 'invite'>(hasStaffInvite ? 'invite' : 'login');
  
  // Customer register states (<60s)
  const [regFullName, setRegFullName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regNationalId, setRegNationalId] = useState('');
  
  // Enterprise stakeholders
  const [selectedEnterpriseRole, setSelectedEnterpriseRole] = useState<'technician' | 'supplier' | 'partner' | 'staff' | 'admin'>(isStaffEntry ? 'staff' : 'technician');
  const [enterpriseAction, setEnterpriseAction] = useState<'login' | 'apply'>('login');
  
  // Technician vetting application form
  const [techFullName, setTechFullName] = useState('');
  const [techNationalId, setTechNationalId] = useState('');
  const [techPhone, setTechPhone] = useState('');
  const [techEmail, setTechEmail] = useState('');
  const [techCounty, setTechCounty] = useState('Nairobi');
  const [techSkills, setTechSkills] = useState('Solar PV, Inverter Sizing, CCTV, Starlink');
  const [techExperience, setTechExperience] = useState('5 Years');
  const [techAppliedSuccess, setTechAppliedSuccess] = useState(false);

  // Supplier vetting application form
  const [supCompanyName, setSupCompanyName] = useState('');
  const [supRegNo, setSupRegNo] = useState('');
  const [supTaxPin, setSupTaxPin] = useState('');
  const [supNationalId, setSupNationalId] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supEmail, setSupEmail] = useState('');
  const [supProducts, setSupProducts] = useState('Hybrid Inverters, Lithium Batteries, CCTV');
  const [supRegions, setSupRegions] = useState('Nairobi & Central Kenya');
  const [supAppliedSuccess, setSupAppliedSuccess] = useState(false);

  // Staff / Admin state
  const [staffId, setStaffId] = useState('');
  const [staffPass, setStaffPass] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);

  const completeGoogleSignIn = async (idToken: string, tenantId?: string) => {
    const response = await fetch(getApiUrl('/api/auth/google/session'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`
      },
      body: JSON.stringify(tenantId ? { tenantId } : {})
    });
    const data = await response.json();

    if (response.status === 409 && data.code === 'TENANT_SELECTION_REQUIRED') {
      setPendingGoogleIdToken(idToken);
      setOrganizationMemberships(data.memberships || []);
      setSelectedTenantId(data.memberships?.[0]?.tenant_id || '');
      return;
    }
    if (!response.ok || !data.success) {
      throw new Error(data.error || 'Your account does not have access to an organization.');
    }

    sessionStorage.setItem('hynova_session_token', data.sessionToken);
    const role = data.tenant?.role || (data.platformAdmin ? 'ADMIN' : '');
    const destinations: Record<string, { view: AppView; role: UserRole }> = {
      CUSTOMER: { view: 'customer-portal', role: 'customer' },
      OWNER: { view: data.user?.email?.toLowerCase() === 'josh@hynovaenterprises.com' ? 'founder-dashboard' : 'admin-portal', role: 'admin' },
      ADMIN: { view: 'staff-portal', role: 'staff' },
      EXECUTIVE: { view: 'admin-portal', role: 'admin' },
      SALES: { view: 'staff-portal', role: 'staff' },
      OPERATIONS: { view: 'staff-portal', role: 'staff' },
      FINANCE: { view: 'staff-portal', role: 'staff' },
      DISPATCH: { view: 'staff-portal', role: 'staff' },
      TECHNICIAN: { view: 'technician-portal', role: 'technician' },
      SUPPLIER: { view: 'supplier-portal', role: 'supplier' },
      PARTNER: { view: 'partner-portal', role: 'partner' }
    };
    const destination = destinations[role];
    if (!destination) throw new Error('Your organization role is not configured for a portal.');
    onSelectPortal(destination.view, destination.role);
    onClose();
  };

  const handleSelectedOrganizationSignIn = async () => {
    if (!pendingGoogleIdToken || !selectedTenantId) return;
    setIsSubmitting(true);
    setGoogleAuthError(null);
    try {
      await completeGoogleSignIn(pendingGoogleIdToken, selectedTenantId);
    } catch (err) {
      console.error('Organization selection failed:', err);
      setGoogleAuthError(err instanceof Error ? err.message : 'Could not open that organization.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const completeFirebaseSession = async (idToken: string) => {
    const response = await fetch(getApiUrl('/api/auth/session'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
      body: JSON.stringify({})
    });
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.error || 'Your account does not have HYNOVA access.');
    sessionStorage.setItem('hynova_session_token', data.sessionToken);
    const role = data.tenant?.role || (data.platformAdmin ? 'ADMIN' : '');
    const destinations: Record<string, { view: AppView; role: UserRole }> = {
      CUSTOMER: { view: 'customer-portal', role: 'customer' },
      OWNER: { view: data.user?.email?.toLowerCase() === 'josh@hynovaenterprises.com' ? 'founder-dashboard' : 'admin-portal', role: 'admin' },
      ADMIN: { view: 'staff-portal', role: 'staff' },
      EXECUTIVE: { view: 'staff-portal', role: 'staff' },
      SALES: { view: 'staff-portal', role: 'staff' },
      OPERATIONS: { view: 'staff-portal', role: 'staff' },
      FINANCE: { view: 'staff-portal', role: 'staff' },
      DISPATCH: { view: 'staff-portal', role: 'staff' },
      TECHNICIAN: { view: 'technician-portal', role: 'technician' },
      SUPPLIER: { view: 'supplier-portal', role: 'supplier' },
      PARTNER: { view: 'partner-portal', role: 'partner' }
    };
    const destination = destinations[role];
    if (!destination) throw new Error('Your organization role is not configured for a portal.');
    onSelectPortal(destination.view, destination.role);
    onClose();
  };

  const handleSendInvitationSignInLink = async () => {
    setGoogleAuthError(null);
    if (!email.trim()) { setGoogleAuthError('Enter the invited HYNOVA work email address.'); return; }
    setIsSubmitting(true);
    try {
      await sendStaffInvitationSignInLink(email, window.location.href);
      setInvitationLinkSent(true);
      setGoogleAuthError(null);
    } catch (err) {
      setGoogleAuthError(err instanceof Error ? err.message : 'A secure sign-in link could not be sent.');
    } finally {
      setIsSubmitting(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const actionParams = new URLSearchParams(window.location.search);
    const continueUrl = actionParams.get('continueUrl');
    const inviteReturnUrl = continueUrl ? new URL(continueUrl) : new URL(window.location.href);
    const inviteToken = inviteReturnUrl.searchParams.get('invite');
    const inviteEmail = inviteReturnUrl.searchParams.get('email') || '';
    if (inviteEmail && !email) setEmail(inviteEmail);
    const isEmailLink = actionParams.get('mode') === 'signIn' || actionParams.has('oobCode');
    if (!inviteToken || !isEmailLink || !inviteEmail) return;
    let cancelled = false;
    setIsSubmitting(true);
    completeStaffInvitationSignInLink(inviteEmail, window.location.href)
      .then(async (result) => {
        if (cancelled) return;
        const accepted = await fetch(getApiUrl('/api/organization-invites/accept'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${result.idToken}` },
          body: JSON.stringify({ inviteToken })
        });
        const acceptedData = await accepted.json();
        if (!accepted.ok || !acceptedData.success) throw new Error(acceptedData.error || 'Invitation could not be accepted.');
        window.history.replaceState({}, '', window.location.pathname);
        await completeFirebaseSession(result.idToken);
      })
      .catch((err) => { if (!cancelled) setGoogleAuthError(err instanceof Error ? err.message : 'Invitation activation failed.'); })
      .finally(() => { if (!cancelled) setIsSubmitting(false); });
    return () => { cancelled = true; };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleEmailPasswordSignIn = async () => {
    setIsSubmitting(true);
    setGoogleAuthError(null);
    try {
      let result;
      if (staffAuthMode === 'invite') {
        try {
          // New invitees create credentials; pre-provisioned Firebase identities
          // sign in with their existing credentials and then accept the invite.
          result = await createEmailPasswordAccount(email, password);
        } catch (createError: any) {
          if (createError?.code !== 'auth/email-already-in-use') throw createError;
          result = await emailPasswordSignIn(email, password);
        }
      } else {
        result = await emailPasswordSignIn(email, password);
      }
      if (!result.user.emailVerified) {
        await sendStaffEmailVerification(`${window.location.origin}${window.location.pathname}`);
        throw new Error('Your email address is not verified yet. We have sent a verification link to your inbox. Open that link, then return here and sign in again.');
      }
      const inviteToken = new URLSearchParams(window.location.search).get('invite');
      if (inviteToken) {
        const accepted = await fetch(getApiUrl('/api/organization-invites/accept'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${result.idToken}` },
          body: JSON.stringify({ inviteToken })
        });
        const acceptedData = await accepted.json();
        if (!accepted.ok || !acceptedData.success) throw new Error(acceptedData.error || 'Invitation could not be accepted.');
        window.history.replaceState({}, '', window.location.pathname);
      }
      await completeFirebaseSession(result.idToken);
    } catch (err) {
      setGoogleAuthError(err instanceof Error ? err.message : 'Email and password sign-in failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStaffPasswordReset = async () => {
    setGoogleAuthError(null);
    if (!email.trim()) { setGoogleAuthError('Enter your HYNOVA work email address first.'); return; }
    setIsSubmitting(true);
    try {
      await sendStaffPasswordReset(email);
      setGoogleAuthError('If an account is registered for this email and password sign-in is enabled, a password reset email has been sent. Check your inbox and spam folder.');
    } catch (err) {
      setGoogleAuthError(err instanceof Error ? err.message : 'Password reset could not be requested.');
    } finally { setIsSubmitting(false); }
  };

  const handleEnterpriseGoogleSignIn = async () => {
    setIsSubmitting(true);
    setGoogleAuthError(null);
    try {
      const result = await googleSignIn();
      if (result) {
        const inviteToken = new URLSearchParams(window.location.search).get('invite');
        if (inviteToken) {
          const accepted = await fetch(getApiUrl('/api/organization-invites/accept'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${result.idToken}` },
            body: JSON.stringify({ inviteToken })
          });
          const acceptedData = await accepted.json();
          if (!accepted.ok || !acceptedData.success) throw new Error(acceptedData.error || 'Invitation could not be accepted.');
          window.history.replaceState({}, '', window.location.pathname);
        }
        await completeGoogleSignIn(result.idToken);
      }
    } catch (err) {
      console.error('Google organization sign-in error:', err);
      setGoogleAuthError(err instanceof Error ? err.message : 'Google sign-in failed. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle Technician Application Submit
  const handleTechApplySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setTechAppliedSuccess(true);
    setTimeout(() => {
      setTechAppliedSuccess(false);
      onSelectPortal('technician-portal', 'technician');
      onClose();
    }, 2000);
  };

  // Handle Supplier Application Submit
  const handleSupApplySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSupAppliedSuccess(true);
    setTimeout(() => {
      setSupAppliedSuccess(false);
      onSelectPortal('supplier-portal', 'supplier');
      onClose();
    }, 2000);
  };

  return (
    <div className={`fixed inset-0 z-50 flex items-center justify-center p-4 animate-in fade-in-50 ${isStaffEntry ? "staff-entry-shell overflow-y-auto bg-[#171719]" : "bg-[#1E1B1C]/65 backdrop-blur-xs"}`} role="dialog" aria-modal="true" aria-labelledby="hynova-login-title">
      <div className={`bg-[#FFFFFF] border border-[#EEECEC] shadow-2xl w-full overflow-hidden animate-in zoom-in-95 flex flex-col max-h-[94vh] ${isStaffEntry ? "staff-entry-card relative max-w-md rounded-3xl" : "max-w-lg rounded-3xl"}`}>
        
        {/* MODAL HEADER */}
        <div className="p-6 border-b border-[#EEECEC] flex items-center justify-between bg-gradient-to-r from-[#FFFFFF] via-[#EEECEC]/30 to-[#FFFFFF]">
          {gatewayView === 'enterprise' ? (
            <div className="flex items-center gap-2">
              {!isStaffEntry && <button
                onClick={() => setGatewayView('customer')}
                className="p-1.5 rounded-xl hover:bg-[#EEECEC] text-[#5C4D50] hover:text-[#1E1B1C] transition-colors cursor-pointer"
                title="Back to Customer Login"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>}
              <div>
                <h2 id="hynova-login-title" className="text-lg font-black text-[#1E1B1C] flex items-center gap-1.5">
                  <Shield className="w-4 h-4 text-[#C01E25]" />
                  <span>{isStaffEntry ? 'HYNOVA Staff Sign In' : 'Enterprise Stakeholder Portal'}</span>
                </h2>
                <p className="text-xs text-[#5C4D50]">
                  {isStaffEntry ? 'Secure access for authorised HYNOVA personnel' : 'Vetted Technicians, Bonded Suppliers & Partners'}
                </p>
              </div>
            </div>
          ) : (
            <div>
              <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#C01E25] mb-0.5">
                <Sparkles className="w-3.5 h-3.5" />
                <span>HYNOVA Customer Portal</span>
              </div>
              <h2 className="text-xl font-black text-[#1E1B1C]">
                Sign in with Google
              </h2>
              <p className="text-xs text-[#5C4D50]">
                Google authentication for HYNOVA accounts
              </p>
            </div>
          )}

          {!isStaffEntry && <button onClick={onClose} className="p-3 min-h-12 min-w-12 rounded-xl text-[#5C4D50] hover:text-[#1E1B1C] hover:bg-[#EEECEC] transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#BB0D15]" aria-label="Close dialog"><X className="w-5 h-5" /></button>}
        </div>

        {/* MODAL CONTENT */}
        <div className={`overflow-y-auto space-y-6 ${isStaffEntry ? "px-6 py-7 sm:px-8" : "p-6"}`}>
          
          {/* ========================================================= */}
          {/* VIEW 1: PUBLIC CUSTOMER EXPERIENCE (CLEAN & SIMPLE)       */}
          {/* ========================================================= */}
          {gatewayView === 'customer' && (
            <div className="space-y-4 text-center">
              <p className="text-sm text-[#5C4D50]">Customer sign-in options.</p>
              {googleAuthError && <p className="text-sm text-rose-700" role="alert">{googleAuthError}</p>}
              {organizationMemberships.length > 1 ? (
                <div className="space-y-3">
                  <label className="block text-left text-xs font-bold text-[#5C4D50]">Choose an organization</label>
                  <select value={selectedTenantId} onChange={(event) => setSelectedTenantId(event.target.value)} className="w-full p-3 rounded-xl border border-[#EEECEC]">
                    {organizationMemberships.map((membership) => <option key={membership.tenant_id} value={membership.tenant_id}>{membership.name}</option>)}
                  </select>
                  <button type="button" disabled={isSubmitting} onClick={handleSelectedOrganizationSignIn} className="w-full bg-[#C01E25] text-white font-bold py-3 rounded-xl">Continue</button>
                </div>
              ) : (
                <button type="button" disabled={isSubmitting} onClick={handleEnterpriseGoogleSignIn} className="w-full bg-[#C01E25] text-white font-bold py-3 rounded-xl">
                  {isSubmitting ? 'Signing in…' : 'Continue with Google'}
                </button>
              )}
            </div>
          )}

          {/* ========================================================= */}
          {/* VIEW 2: NON-PUBLIC ENTERPRISE & ROLE-BASED ACCESS GATEWAY */}
          {/* ========================================================= */}
          {gatewayView === 'enterprise' && (
            <div className="mx-auto w-full max-w-md space-y-5 py-2">
              {isStaffEntry ? (
                <div className="space-y-5">
                  
                    <div className="space-y-5">
                      <div className="space-y-1 text-center">
                        <h3 className="text-xl font-extrabold text-[#2D2D2D]">{staffAuthMode === 'invite' ? 'Create your staff account' : 'Welcome back'}</h3>
                        <p className="text-sm text-[#777777]">{staffAuthMode === 'invite' ? 'Use the invitation sent to your HYNOVA work email.' : 'Sign in to your HYNOVA workspace.'}</p>
                      </div>
                      {staffAuthMode === 'invite' && !hasStaffInvite ? (
                        <div className="space-y-3 rounded-xl border border-[#F1CFD0] bg-[#FDF6F6] p-4">
                          <p className="text-sm font-semibold text-[#2D2D2D]">A HYNOVA invitation is required.</p>
                          <p className="text-xs text-[#6B6263]">Staff accounts cannot be created through public registration. Ask your HYNOVA administrator to send you an invitation, then open the invitation link to finish setting up your account.</p>
                          <button type="button" onClick={() => setStaffAuthMode('login')} className="text-sm font-bold text-[#BB0D15] hover:underline">Back</button>
                        </div>
                      ) : (
                        <>
                          <div className="space-y-4">
                            <label className="block text-sm font-semibold text-[#2D2D2D]">
                              Work email
                              <input type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} placeholder="you@hynovaenterprises.com" className="mt-1.5 w-full rounded-xl border border-[#D5D5D5] bg-white px-4 py-3 text-base outline-none transition focus:border-[#BB0D15] focus:ring-2 focus:ring-[#BB0D15]/20" />
                            </label>
                            {staffAuthMode === 'login' && (
                              <>
                                <label className="block text-sm font-semibold text-[#2D2D2D]">
                                  Password
                                  <input type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} placeholder="Enter your password" className="mt-1.5 w-full rounded-xl border border-[#D5D5D5] bg-white px-4 py-3 text-sm outline-none transition focus:border-[#BB0D15] focus:ring-2 focus:ring-[#BB0D15]/10" />
                                </label>
                                <div className="flex justify-end"><button type="button" onClick={handleStaffPasswordReset} disabled={isSubmitting} className="text-sm font-semibold text-[#BB0D15] hover:underline disabled:opacity-50">Forgot password?</button></div>
                                <button type="button" onClick={handleEmailPasswordSignIn} disabled={isSubmitting || !email.trim() || !password} className="w-full rounded-xl bg-[#BB0D15] min-h-12 py-3.5 text-base font-extrabold text-white shadow-sm transition hover:bg-[#920A10] disabled:cursor-not-allowed disabled:opacity-50">{isSubmitting ? 'Signing in…' : 'Sign in'}</button>
                              </>
                            )}
                            {staffAuthMode === 'invite' && (
                              <>
                                <p className="text-xs text-[#6B6263]">For security, HYNOVA will email you a one-time sign-in link to verify this address. You won't need an existing password.</p>
                                <button type="button" onClick={handleSendInvitationSignInLink} disabled={isSubmitting || !email.trim() || invitationLinkSent} className="w-full rounded-xl bg-[#BB0D15] py-3.5 text-sm font-extrabold text-white shadow-sm transition hover:bg-[#920A10] disabled:cursor-not-allowed disabled:opacity-50">{isSubmitting ? 'Sending secure link…' : invitationLinkSent ? 'Sign-in link sent' : 'Email me a secure sign-in link'}</button>
                                {invitationLinkSent && <p className="rounded-xl border border-[#B7DCC3] bg-[#EAF5EE] px-3 py-2 text-xs text-[#23633B]">Check your inbox and spam folder. Open the latest sign-in link on this device to activate your HYNOVA account.</p>}
                              </>
                            )}
                          </div>
                          {<button type="button" onClick={handleEnterpriseGoogleSignIn} disabled={isSubmitting} className="w-full rounded-xl border border-[#D5D5D5] bg-white min-h-12 py-3 text-base font-bold text-[#2D2D2D] transition hover:bg-[#F7F7F7] disabled:opacity-50">
                            Continue with Google <span className="font-normal text-[#8C8C8C]">(optional)</span>
                          </button>}
                        </>
                      )}
                      {googleAuthError && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{googleAuthError}</p>}
                      {organizationMemberships.length > 1 && pendingGoogleIdToken && (
                        <div className="space-y-2 rounded-xl border border-[#E7E1E1] p-3">
                          <label className="text-xs font-bold text-[#5C4D50]" htmlFor="organization-select">Choose your organization</label>
                          <select id="organization-select" value={selectedTenantId} onChange={event => setSelectedTenantId(event.target.value)} className="w-full rounded-xl border border-[#D5D5D5] bg-white p-3 text-sm">
                            {organizationMemberships.map(membership => <option key={membership.tenant_id} value={membership.tenant_id}>{membership.name} — {membership.role}</option>)}
                          </select>
                          <button type="button" onClick={handleSelectedOrganizationSignIn} disabled={isSubmitting || !selectedTenantId} className="w-full rounded-xl bg-[#BB0D15] py-3 text-sm font-bold text-white disabled:opacity-50">Continue</button>
                        </div>
                      )}
                      {hasStaffInvite && <button type="button" onClick={() => setStaffAuthMode('invite')} className="w-full text-center text-xs font-semibold text-[#BB0D15] hover:underline">Return to account setup</button>}
                      <p className="text-center text-xs text-[#8C8C8C]">New to HYNOVA? Contact your administrator to receive an invitation. Your access and permissions are verified securely by HYNOVA.</p>
                    </div>
                </div>
              ) : (
                <div className="space-y-4">
              {/* Stakeholder Role Selector */}
              <div>
                <label className="text-xs font-bold text-[#5C4D50] block mb-1.5">Select Stakeholder Role</label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {[
                    { id: 'technician', label: 'Technician', icon: Wrench },
                    { id: 'supplier', label: 'Supplier', icon: Store },
                    { id: 'partner', label: 'Partner', icon: Building2 },
                    { id: 'staff', label: 'Staff Ops', icon: User },
                    { id: 'admin', label: 'Admin', icon: ShieldCheck },
                  ].map((r) => {
                    const Icon = r.icon;
                    const isSel = selectedEnterpriseRole === r.id;
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => {
                          setSelectedEnterpriseRole(r.id as any);
                          setEnterpriseAction('login');
                        }}
                        className={`p-2.5 rounded-xl text-xs font-bold border flex items-center gap-2 transition-all cursor-pointer ${
                          isSel
                            ? 'bg-[#C01E25] text-white border-[#C01E25]'
                            : 'bg-[#EEECEC]/50 border-[#EEECEC] text-[#5C4D50] hover:bg-[#EEECEC]'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{r.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Vetting Note for Non-Customer Roles */}
              <div className="p-3 rounded-xl bg-[#EEECEC]/50 border border-[#EEECEC] text-[11px] text-[#5C4D50] flex items-start gap-2">
                <Shield className="w-4 h-4 text-[#C01E25] shrink-0 mt-0.5" />
                <span>
                  <strong>National ID verification required</strong> for all technicians, suppliers, enterprise partners, and staff personnel in accordance with Kenyan licensing regulations.
                </span>
              </div>

              {/* Sub-action for Technician & Supplier: Log In vs Apply / Onboard */}
              {(selectedEnterpriseRole === 'technician' || selectedEnterpriseRole === 'supplier') && (
                <div className="flex rounded-xl bg-[#EEECEC] p-1 text-xs font-extrabold">
                  <button
                    type="button"
                    onClick={() => setEnterpriseAction('login')}
                    className={`flex-1 py-1.5 rounded-lg transition-all cursor-pointer ${
                      enterpriseAction === 'login' ? 'bg-[#FFFFFF] text-[#C01E25]' : 'text-[#5C4D50]'
                    }`}
                  >
                    Accredited Login
                  </button>
                  <button
                    type="button"
                    onClick={() => setEnterpriseAction('apply')}
                    className={`flex-1 py-1.5 rounded-lg transition-all cursor-pointer ${
                      enterpriseAction === 'apply' ? 'bg-[#FFFFFF] text-[#C01E25]' : 'text-[#5C4D50]'
                    }`}
                  >
                    {selectedEnterpriseRole === 'technician' ? 'Technician Application' : 'Supplier Onboarding'}
                  </button>
                </div>
              )}

              {/* ROLE SPECIFIC FORMS */}
              {/* 1. TECHNICIAN APPLICATION */}
              {selectedEnterpriseRole === 'technician' && enterpriseAction === 'apply' && (
                techAppliedSuccess ? (
                  <div className="p-6 rounded-2xl bg-[#F0C9CB]/30 border border-[#C01E25] text-center space-y-2">
                    <CheckCircle2 className="w-8 h-8 text-[#C01E25] mx-auto" />
                    <h4 className="font-bold text-[#1E1B1C]">Application Submitted for Vetting</h4>
                    <p className="text-xs text-[#5C4D50]">
                      National ID and certifications under verification. Logging you into the Technician Demo Sandbox...
                    </p>
                  </div>
                ) : (
                  <form onSubmit={handleTechApplySubmit} className="space-y-3">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-xs font-bold text-[#5C4D50] block mb-1">Full Legal Name</label>
                        <input
                          type="text"
                          required
                          value={techFullName}
                          onChange={(e) => setTechFullName(e.target.value)}
                          placeholder="As on National ID"
                          className="w-full text-xs p-2 rounded-lg border border-[#EEECEC] bg-[#EEECEC]/20"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-bold text-[#5C4D50] block mb-1">National ID Number *</label>
                        <input
                          type="text"
                          required
                          value={techNationalId}
                          onChange={(e) => setTechNationalId(e.target.value)}
                          placeholder="e.g. 28941029"
                          className="w-full text-xs p-2 rounded-lg border border-[#EEECEC] bg-[#EEECEC]/20 font-mono"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-xs font-bold text-[#5C4D50] block mb-1">Phone Number</label>
                        <input
                          type="tel"
                          required
                          value={techPhone}
                          onChange={(e) => setTechPhone(e.target.value)}
                          placeholder="07XX XXX XXX"
                          className="w-full text-xs p-2 rounded-lg border border-[#EEECEC] bg-[#EEECEC]/20"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-bold text-[#5C4D50] block mb-1">Primary County</label>
                        <input
                          type="text"
                          required
                          value={techCounty}
                          onChange={(e) => setTechCounty(e.target.value)}
                          placeholder="e.g. Nakuru, Nairobi"
                          className="w-full text-xs p-2 rounded-lg border border-[#EEECEC] bg-[#EEECEC]/20"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-xs font-bold text-[#5C4D50] block mb-1">Technical Skills & Certifications</label>
                      <input
                        type="text"
                        value={techSkills}
                        onChange={(e) => setTechSkills(e.target.value)}
                        placeholder="e.g. Solar PV Class T3, Hikvision VCP, Fiber Splicing"
                        className="w-full text-xs p-2 rounded-lg border border-[#EEECEC] bg-[#EEECEC]/20"
                      />
                    </div>

                    <button
                      type="submit"
                      className="w-full bg-[#C01E25] hover:bg-[#a1181e] text-white font-bold text-xs py-3 rounded-xl transition-colors cursor-pointer"
                    >
                      Submit Technician Credentials for Vetting
                    </button>
                  </form>
                )
              )}

              {/* 2. SUPPLIER APPLICATION */}
              {selectedEnterpriseRole === 'supplier' && enterpriseAction === 'apply' && (
                supAppliedSuccess ? (
                  <div className="p-6 rounded-2xl bg-[#F0C9CB]/30 border border-[#C01E25] text-center space-y-2">
                    <CheckCircle2 className="w-8 h-8 text-[#C01E25] mx-auto" />
                    <h4 className="font-bold text-[#1E1B1C]">Supplier Vetting In Progress</h4>
                    <p className="text-xs text-[#5C4D50]">
                      Business Registration & Tax PIN being verified against KRA / BRS databases. Logging you into Supplier Portal...
                    </p>
                  </div>
                ) : (
                  <form onSubmit={handleSupApplySubmit} className="space-y-3">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-xs font-bold text-[#5C4D50] block mb-1">Company / Entity Name</label>
                        <input
                          type="text"
                          required
                          value={supCompanyName}
                          onChange={(e) => setSupCompanyName(e.target.value)}
                          placeholder="e.g. Bonded Solar Ltd"
                          className="w-full text-xs p-2 rounded-lg border border-[#EEECEC] bg-[#EEECEC]/20"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-bold text-[#5C4D50] block mb-1">Business Reg #</label>
                        <input
                          type="text"
                          required
                          value={supRegNo}
                          onChange={(e) => setSupRegNo(e.target.value)}
                          placeholder="PVT-XXXXXX"
                          className="w-full text-xs p-2 rounded-lg border border-[#EEECEC] bg-[#EEECEC]/20 font-mono"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-xs font-bold text-[#5C4D50] block mb-1">KRA Tax PIN</label>
                        <input
                          type="text"
                          required
                          value={supTaxPin}
                          onChange={(e) => setSupTaxPin(e.target.value)}
                          placeholder="P051XXXXXXX"
                          className="w-full text-xs p-2 rounded-lg border border-[#EEECEC] bg-[#EEECEC]/20 font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-bold text-[#5C4D50] block mb-1">Director National ID *</label>
                        <input
                          type="text"
                          required
                          value={supNationalId}
                          onChange={(e) => setSupNationalId(e.target.value)}
                          placeholder="e.g. 21948201"
                          className="w-full text-xs p-2 rounded-lg border border-[#EEECEC] bg-[#EEECEC]/20 font-mono"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-xs font-bold text-[#5C4D50] block mb-1">Products Supplied</label>
                      <input
                        type="text"
                        value={supProducts}
                        onChange={(e) => setSupProducts(e.target.value)}
                        placeholder="e.g. Solar inverters, lithium batteries, CCTV, Starlink mounts"
                        className="w-full text-xs p-2 rounded-lg border border-[#EEECEC] bg-[#EEECEC]/20"
                      />
                    </div>

                    <button
                      type="submit"
                      className="w-full bg-[#C01E25] hover:bg-[#a1181e] text-white font-bold text-xs py-3 rounded-xl transition-colors cursor-pointer"
                    >
                      Submit Supplier Onboarding Application
                    </button>
                  </form>
                )
              )}

              {/* 3. STANDARD LOGIN FOR ENTERPRISE STAKEHOLDER */}
              {enterpriseAction === 'login' && (
                <div className="space-y-3">
                  <p className="text-xs text-[#5C4D50]">
                    Staff can sign in with their HYNOVA email and password. Google sign-in is optional. Access and role are verified by the server.
                  </p>
                  {(selectedEnterpriseRole === 'staff' || selectedEnterpriseRole === 'admin') && (
                    <div className="space-y-3">
                      <div className="flex rounded-xl bg-[#EEECEC] p-1 text-xs font-bold">
                        <button type="button" onClick={() => setStaffAuthMode('login')} className={`flex-1 rounded-lg py-2 ${staffAuthMode === 'login' ? 'bg-white text-[#BB0D15]' : 'text-[#5C4D50]'}`}>Sign in</button>
                        <button type="button" onClick={() => setStaffAuthMode('invite')} className={`flex-1 rounded-lg py-2 ${staffAuthMode === 'invite' ? 'bg-white text-[#BB0D15]' : 'text-[#5C4D50]'}`}>Set up invited account</button>
                      </div>
                      <label className="block text-xs font-bold text-[#5C4D50]">Username (HYNOVA work email)<input type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} placeholder="name@hynovaenterprises.com" className="mt-1 w-full rounded-xl border border-[#EEECEC] p-3 text-sm" /></label>
                      <label className="block text-xs font-bold text-[#5C4D50]">Password<input type="password" autoComplete={staffAuthMode === 'login' ? 'current-password' : 'new-password'} required value={password} onChange={e => setPassword(e.target.value)} placeholder={staffAuthMode === 'login' ? 'Enter your password' : 'Create a strong password (12+ characters)'} minLength={staffAuthMode === 'invite' ? 12 : undefined} className="mt-1 w-full rounded-xl border border-[#EEECEC] p-3 text-sm" /></label>
                      <button type="button" onClick={handleEmailPasswordSignIn} disabled={isSubmitting || !email.trim() || password.length < (staffAuthMode === 'invite' ? 12 : 1)} className="w-full rounded-xl bg-[#BB0D15] py-3 text-sm font-extrabold text-white disabled:opacity-50">
                        {isSubmitting ? 'Verifying account…' : staffAuthMode === 'invite' ? 'Create account and accept invitation' : 'Sign in with email'}
                      </button>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={handleEnterpriseGoogleSignIn}
                    disabled={isSubmitting}
                    className="w-full bg-[#1E1B1C] hover:bg-[#C01E25] text-[#FFFFFF] font-extrabold text-xs sm:text-sm py-3.5 rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <span>{isSubmitting ? 'Verifying organization access…' : 'Continue with Google (optional)'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  {googleAuthError && <p role="alert" className="text-xs text-rose-700">{googleAuthError}</p>}
                  {organizationMemberships.length > 1 && pendingGoogleIdToken && (
                    <div className="space-y-2">
                      <label className="text-xs font-bold text-[#5C4D50]" htmlFor="organization-select">
                        Choose your organization
                      </label>
                      <select
                        id="organization-select"
                        value={selectedTenantId}
                        onChange={(event) => setSelectedTenantId(event.target.value)}
                        className="w-full text-xs sm:text-sm p-3 rounded-xl border border-[#EEECEC] bg-white"
                      >
                        {organizationMemberships.map((membership) => (
                          <option key={membership.tenant_id} value={membership.tenant_id}>
                            {membership.name} — {membership.role}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={handleSelectedOrganizationSignIn}
                        disabled={isSubmitting || !selectedTenantId}
                        className="w-full bg-[#C01E25] hover:bg-[#a1181e] text-white font-bold text-xs py-3 rounded-xl disabled:opacity-50"
                      >
                        Open organization
                      </button>
                    </div>
                  )}
                </div>
              )}
                </div>
              )}
            </div>
          )}

        </div>
      </div>
    </div>
  );
};
