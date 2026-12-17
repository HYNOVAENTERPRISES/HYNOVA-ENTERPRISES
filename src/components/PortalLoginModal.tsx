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
import {
  googleSignIn,
  signInWithCustomerEmail,
  createCustomerEmailAccount,
  sendCustomerPasswordReset,
  resendCustomerVerificationEmail,
  refreshCurrentFirebaseUser
} from '../services/authService';
import { getApiUrl } from '../services/apiConfig';

interface PortalLoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectPortal: (view: AppView, role: UserRole) => void;
  currentRole?: UserRole;
  onNavigate?: (view: AppView) => void;
  initialMode?: 'login' | 'register';
  onAuthModeChange?: (mode: 'login' | 'register') => void;
}

export const PortalLoginModal: React.FC<PortalLoginModalProps> = ({
  isOpen,
  onClose,
  onSelectPortal,
  onNavigate,
  initialMode = 'login',
  onAuthModeChange,
}) => {
  // Main view: 'customer' or 'enterprise'
  const [gatewayView, setGatewayView] = useState<'customer' | 'enterprise'>('customer');
  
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
  const [customerAuthMode, setCustomerAuthMode] = useState<'login' | 'register'>('login');
  const [customerAuthMessage, setCustomerAuthMessage] = useState<string | null>(null);
  const [canCompleteRegistration, setCanCompleteRegistration] = useState(false);
  
  // Customer register states (<60s)
  const [regFullName, setRegFullName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');

  
  // Enterprise stakeholders
  const [selectedEnterpriseRole, setSelectedEnterpriseRole] = useState<'technician' | 'supplier' | 'partner' | 'staff' | 'admin'>('technician');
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

  useEffect(() => {
    if (isOpen) setCustomerAuthMode(initialMode);
  }, [isOpen, initialMode]);

  if (!isOpen) return null;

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
      OWNER: { view: 'admin-portal', role: 'admin' },
      ADMIN: { view: 'admin-portal', role: 'admin' },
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

  const handleEnterpriseGoogleSignIn = async () => {
    setIsSubmitting(true);
    setGoogleAuthError(null);
    try {
      const result = await googleSignIn();
      if (result) await completeGoogleSignIn(result.idToken);
    } catch (err) {
      console.error('Google organization sign-in error:', err);
      setGoogleAuthError(err instanceof Error ? err.message : 'Google sign-in failed. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const completeCustomerRegistration = async (idToken: string, fullName: string, phone: string) => {
    const response = await fetch(getApiUrl('/api/auth/customer/register'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
      body: JSON.stringify({ fullName, phone })
    });
    const data = await response.json();
    if (!response.ok || !data.success) {
      throw new Error(data.error || 'Customer account registration could not be completed.');
    }
    sessionStorage.setItem('hynova_session_token', data.sessionToken);
    setCanCompleteRegistration(false);
    onSelectPortal('customer-portal', 'customer');
    onClose();
  };

  const finishCustomerRegistration = async () => {
    setIsSubmitting(true);
    setGoogleAuthError(null);
    setCustomerAuthMessage(null);
    try {
      const user = await refreshCurrentFirebaseUser();
      if (!user) throw new Error('Please sign in with your Google or email account first.');
      if (!user.emailVerified) {
        await resendCustomerVerificationEmail(user);
        throw new Error('Please verify your email using the link we just sent, then select Complete customer registration again.');
      }
      await completeCustomerRegistration(await user.getIdToken(true), regFullName || user.displayName || '', regPhone);
    } catch (err) {
      setGoogleAuthError(err instanceof Error ? err.message : 'Customer registration could not be completed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCustomerEmailRegister = async (event: React.FormEvent) => {
    event.preventDefault();
    setIsSubmitting(true);
    setGoogleAuthError(null);
    setCustomerAuthMessage(null);
    try {
      const current = await refreshCurrentFirebaseUser();
      if (current && current.email?.toLowerCase() === regEmail.trim().toLowerCase()) {
        if (!current.emailVerified) {
          await resendCustomerVerificationEmail(current);
          setCanCompleteRegistration(true);
          setCustomerAuthMessage('Verify your email using the link we sent. Return here and select Complete customer registration.');
          return;
        }
        await completeCustomerRegistration(await current.getIdToken(true), regFullName, regPhone);
        return;
      }
      const user = await createCustomerEmailAccount(regEmail, regPassword, regFullName);
      setEmail(regEmail);
      setPassword('');
      setCanCompleteRegistration(true);
      setCustomerAuthMessage(`We sent a verification link to ${user.email}. Verify your email, then select Complete customer registration.`);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      const message = code === 'auth/email-already-in-use'
        ? 'An account already exists for this email. Sign in, then complete customer registration if you have not created your HYNOVA customer account yet.'
        : err instanceof Error ? err.message : 'Account creation failed. Please try again.';
      setGoogleAuthError(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCustomerEmailLogin = async (event: React.FormEvent) => {
    event.preventDefault();
    setIsSubmitting(true);
    setGoogleAuthError(null);
    setCustomerAuthMessage(null);
    try {
      const user = await signInWithCustomerEmail(email, password);
      if (!user.emailVerified) {
        await (await import('firebase/auth')).sendEmailVerification(user);
        setCanCompleteRegistration(true);
        throw new Error('Please verify your email using the link we sent. Then select Complete customer registration.');
      }
      await completeGoogleSignIn(await user.getIdToken(true));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Sign-in failed. Please check your details.';
      if (message.includes('no organization access')) setCanCompleteRegistration(true);
      setGoogleAuthError(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCustomerGoogleSignIn = async () => {
    setIsSubmitting(true);
    setGoogleAuthError(null);
    setCustomerAuthMessage(null);
    try {
      const result = await googleSignIn();
      if (!result) return;
      if (customerAuthMode === 'register') {
        await completeCustomerRegistration(
          result.idToken,
          regFullName.trim() || result.user.displayName || '',
          regPhone
        );
      } else {
        try {
          await completeGoogleSignIn(result.idToken);
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Google sign-in failed.';
          if (message.includes('no organization access')) setCanCompleteRegistration(true);
          throw err;
        }
      }
    } catch (err) {
      setGoogleAuthError(err instanceof Error ? err.message : 'Google sign-in failed. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCustomerPasswordReset = async () => {
    setGoogleAuthError(null);
    setCustomerAuthMessage(null);
    if (!email.trim()) {
      setGoogleAuthError('Enter your email address first, then select Forgot password.');
      return;
    }
    setIsSubmitting(true);
    try {
      await sendCustomerPasswordReset(email);
      setCustomerAuthMessage('If an account exists for that email, Firebase has sent a password reset link.');
    } catch (err) {
      setGoogleAuthError(err instanceof Error ? err.message : 'Password reset could not be sent.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Applications never grant portal access. Technician applications use the dedicated,
  // backend-connected application journey; activation requires an administrator approval.
  const handleTechApplySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setTechAppliedSuccess(true);
  };

  // Supplier access is invitation-controlled; a public form cannot assign this role.
  const handleSupApplySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSupAppliedSuccess(true);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1E1B1C]/65 backdrop-blur-xs animate-in fade-in-50">
      <div className="bg-[#FFFFFF] border border-[#EEECEC] rounded-3xl shadow-2xl max-w-lg w-full overflow-hidden animate-in zoom-in-95 flex flex-col max-h-[90vh]">
        
        {/* MODAL HEADER */}
        <div className="p-6 border-b border-[#EEECEC] flex items-center justify-between bg-gradient-to-r from-[#FFFFFF] via-[#EEECEC]/30 to-[#FFFFFF]">
          {gatewayView === 'enterprise' ? (
            <div className="flex items-center gap-2">
              <button
                onClick={() => setGatewayView('customer')}
                className="p-1.5 rounded-xl hover:bg-[#EEECEC] text-[#5C4D50] hover:text-[#1E1B1C] transition-colors cursor-pointer"
                title="Back to Customer Login"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <div>
                <h2 className="text-lg font-black text-[#1E1B1C] flex items-center gap-1.5">
                  <Shield className="w-4 h-4 text-[#C01E25]" />
                  <span>Enterprise Stakeholder Portal</span>
                </h2>
                <p className="text-xs text-[#5C4D50]">
                  Vetted Technicians, Bonded Suppliers & Partners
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
                Access your HYNOVA account
              </h2>
              <p className="text-xs text-[#5C4D50]">
                Customer login, registration and secure account access
              </p>
            </div>
          )}

          <button
            onClick={onClose}
            className="p-2 rounded-xl text-[#5C4D50] hover:text-[#1E1B1C] hover:bg-[#EEECEC] transition-colors cursor-pointer"
            aria-label="Close dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* MODAL CONTENT */}
        <div className="p-6 overflow-y-auto space-y-6">
          
          {/* ========================================================= */}
          {/* VIEW 1: PUBLIC CUSTOMER EXPERIENCE (CLEAN & SIMPLE)       */}
          {/* ========================================================= */}
          {gatewayView === 'customer' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 rounded-xl bg-[#EEECEC] p-1 text-sm font-bold">
                <button type="button" onClick={() => { setCustomerAuthMode('login'); onAuthModeChange?.('login'); setGoogleAuthError(null); setCustomerAuthMessage(null); }} className={`rounded-lg py-2 ${customerAuthMode === 'login' ? 'bg-white text-[#C01E25] shadow-sm' : 'text-[#5C4D50]'}`}>Login</button>
                <button type="button" onClick={() => { setCustomerAuthMode('register'); onAuthModeChange?.('register'); setGoogleAuthError(null); setCustomerAuthMessage(null); }} className={`rounded-lg py-2 ${customerAuthMode === 'register' ? 'bg-white text-[#C01E25] shadow-sm' : 'text-[#5C4D50]'}`}>Create account</button>
              </div>
              <p className="text-sm text-[#5C4D50] text-center">
                {customerAuthMode === 'login' ? 'Sign in to view your HYNOVA customer account.' : 'Create your HYNOVA customer account. Your email must be verified.'}
              </p>
              {googleAuthError && <p className="text-sm text-rose-700" role="alert">{googleAuthError}</p>}
              {customerAuthMessage && <p className="text-sm text-emerald-800 bg-emerald-50 rounded-xl p-3" role="status">{customerAuthMessage}</p>}
              {customerAuthMode === 'login' ? (
                <>
                  {organizationMemberships.length > 1 ? (
                    <div className="space-y-3">
                      <label className="block text-left text-xs font-bold text-[#5C4D50]">Choose an account</label>
                      <select value={selectedTenantId} onChange={(event) => setSelectedTenantId(event.target.value)} className="w-full p-3 rounded-xl border border-[#EEECEC]">
                        {organizationMemberships.map((membership) => <option key={membership.tenant_id} value={membership.tenant_id}>{membership.name} — {membership.role}</option>)}
                      </select>
                      <button type="button" disabled={isSubmitting} onClick={handleSelectedOrganizationSignIn} className="w-full bg-[#C01E25] text-white font-bold py-3 rounded-xl">Continue</button>
                    </div>
                  ) : (
                    <form onSubmit={handleCustomerEmailLogin} className="space-y-3">
                      <label className="block text-left text-xs font-bold text-[#5C4D50]">Email address
                        <input type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} className="mt-1 w-full p-3 rounded-xl border border-[#EEECEC]" />
                      </label>
                      <label className="block text-left text-xs font-bold text-[#5C4D50]">Password
                        <input type="password" autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)} className="mt-1 w-full p-3 rounded-xl border border-[#EEECEC]" />
                      </label>
                      <button type="button" onClick={handleCustomerPasswordReset} disabled={isSubmitting} className="text-xs font-semibold text-[#5C4D50] underline underline-offset-2">Forgot password?</button>
                      <button type="submit" disabled={isSubmitting} className="w-full bg-[#C01E25] text-white font-bold py-3 rounded-xl">{isSubmitting ? 'Signing in…' : 'Sign in'}</button>
                    </form>
                  )}
                </>
              ) : (
                <form onSubmit={handleCustomerEmailRegister} className="space-y-3">
                  <label className="block text-left text-xs font-bold text-[#5C4D50]">Full name
                    <input type="text" autoComplete="name" minLength={2} maxLength={120} required value={regFullName} onChange={event => setRegFullName(event.target.value)} className="mt-1 w-full p-3 rounded-xl border border-[#EEECEC]" />
                  </label>
                  <label className="block text-left text-xs font-bold text-[#5C4D50]">Phone number
                    <input type="tel" autoComplete="tel" required value={regPhone} onChange={event => setRegPhone(event.target.value)} placeholder="+2547XXXXXXXX" className="mt-1 w-full p-3 rounded-xl border border-[#EEECEC]" />
                  </label>
                  <label className="block text-left text-xs font-bold text-[#5C4D50]">Email address
                    <input type="email" autoComplete="email" required value={regEmail} onChange={event => setRegEmail(event.target.value)} className="mt-1 w-full p-3 rounded-xl border border-[#EEECEC]" />
                  </label>
                  <label className="block text-left text-xs font-bold text-[#5C4D50]">Password
                    <input type="password" autoComplete="new-password" minLength={8} required value={regPassword} onChange={event => setRegPassword(event.target.value)} className="mt-1 w-full p-3 rounded-xl border border-[#EEECEC]" />
                  </label>
                  <button type="submit" disabled={isSubmitting} className="w-full bg-[#C01E25] text-white font-bold py-3 rounded-xl">{isSubmitting ? 'Creating account…' : 'Create customer account'}</button>
                  {canCompleteRegistration && (
                    <button type="button" disabled={isSubmitting} onClick={finishCustomerRegistration} className="w-full border border-[#C01E25] text-[#C01E25] font-bold py-3 rounded-xl">I've verified my email — complete registration</button>
                  )}
                </form>
              )}
              {customerAuthMode === 'login' && canCompleteRegistration && (
                <div className="space-y-3 border-t border-[#EEECEC] pt-4">
                  <p className="text-xs text-[#5C4D50]">This sign-in is not yet linked to a HYNOVA customer account. Create one using this verified identity.</p>
                  <label className="block text-left text-xs font-bold text-[#5C4D50]">Full name
                    <input type="text" autoComplete="name" required value={regFullName} onChange={event => setRegFullName(event.target.value)} className="mt-1 w-full p-3 rounded-xl border border-[#EEECEC]" />
                  </label>
                  <label className="block text-left text-xs font-bold text-[#5C4D50]">Phone number
                    <input type="tel" autoComplete="tel" required value={regPhone} onChange={event => setRegPhone(event.target.value)} placeholder="+2547XXXXXXXX" className="mt-1 w-full p-3 rounded-xl border border-[#EEECEC]" />
                  </label>
                  <button type="button" disabled={isSubmitting || !regFullName.trim() || !regPhone.trim()} onClick={finishCustomerRegistration} className="w-full border border-[#C01E25] text-[#C01E25] font-bold py-3 rounded-xl">Create my customer account</button>
                </div>
              )}
              <div className="border-t border-[#EEECEC] pt-4">
                <button type="button" disabled={isSubmitting} onClick={handleCustomerGoogleSignIn} className="w-full border border-[#D9D4D5] text-[#1E1B1C] font-bold py-3 rounded-xl hover:bg-[#EEECEC]/50">
                  {isSubmitting ? 'Please wait…' : customerAuthMode === 'register' ? 'Create account with Google' : 'Continue with Google'}
                </button>
              </div>
            </div>
          )}

          {/* ========================================================= */}
          {/* VIEW 2: NON-PUBLIC ENTERPRISE & ROLE-BASED ACCESS GATEWAY */}
          {/* ========================================================= */}
          {gatewayView === 'enterprise' && (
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
              {selectedEnterpriseRole === 'technician' && (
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
                    onClick={() => {
                      if (selectedEnterpriseRole === 'technician') {
                        onNavigate?.('technician-apply');
                        onClose();
                        return;
                      }
                      setEnterpriseAction('apply');
                    }}
                    className={`flex-1 py-1.5 rounded-lg transition-all cursor-pointer ${
                      enterpriseAction === 'apply' ? 'bg-[#FFFFFF] text-[#C01E25]' : 'text-[#5C4D50]'
                    }`}
                  >
                    Technician Application
                  </button>
                </div>
              )}

              {selectedEnterpriseRole === 'supplier' && (
                <p className="rounded-xl border border-[#EEECEC] bg-[#EEECEC]/40 p-3 text-xs text-[#5C4D50]" role="note">
                  Supplier access is invitation-only. HYNOVA administrators assign supplier access after onboarding review.
                </p>
              )}

              {/* ROLE SPECIFIC FORMS */}
              {/* 1. TECHNICIAN APPLICATION */}
              {selectedEnterpriseRole === 'technician' && enterpriseAction === 'apply' && (
                techAppliedSuccess ? (
                  <div className="p-6 rounded-2xl bg-[#F0C9CB]/30 border border-[#C01E25] text-center space-y-2">
                    <CheckCircle2 className="w-8 h-8 text-[#C01E25] mx-auto" />
                    <h4 className="font-bold text-[#1E1B1C]">Application Review Required</h4>
                    <p className="text-xs text-[#5C4D50]">
                      Your application must be reviewed and approved before technician account access is granted.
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
                    Your Google account must be invited to an organization. Access and role are checked by the server; choosing a role here does not grant access.
                  </p>
                  <button
                    type="button"
                    onClick={handleEnterpriseGoogleSignIn}
                    disabled={isSubmitting}
                    className="w-full bg-[#1E1B1C] hover:bg-[#C01E25] text-[#FFFFFF] font-extrabold text-xs sm:text-sm py-3.5 rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <span>{isSubmitting ? 'Verifying organization access…' : 'Continue with Google'}</span>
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
      </div>
    </div>
  );
};
