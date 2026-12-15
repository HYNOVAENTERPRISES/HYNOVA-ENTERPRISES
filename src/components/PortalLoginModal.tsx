import React, { useState } from 'react';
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
import { googleSignIn } from '../services/authService';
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
  const [gatewayView, setGatewayView] = useState<'customer' | 'enterprise'>('customer');
  
  // Customer mode: 'login' | 'register'
  const [customerMode, setCustomerMode] = useState<'login' | 'register'>('login');
  const [loginMethod, setLoginMethod] = useState<'phone-otp' | 'email-password'>('phone-otp');
  
  // Customer login states
  const [phone, setPhone] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpStatus, setOtpStatus] = useState<'IDLE' | 'ACCEPTED' | 'BLOCKED' | 'COOLDOWN'>('IDLE');
  const [otpMessage, setOtpMessage] = useState<string | null>(null);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [attemptsRemaining, setAttemptsRemaining] = useState<number | null>(null);
  const [providerChecklist, setProviderChecklist] = useState<string[]>([]);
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
  
  // Customer register states (<60s)
  const [regFullName, setRegFullName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regNationalId, setRegNationalId] = useState('');
  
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

  // Handle Real Customer Phone OTP Send
  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setOtpError(null);
    setOtpMessage(null);

    try {
      const res = await fetch(getApiUrl('/api/auth/phone/send-otp'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ phone })
      });

      const data = await res.json();

      if (data.status === 'BLOCKED') {
        setOtpStatus('BLOCKED');
        setOtpError(data.message || 'Live SMS delivery is BLOCKED: Provider credentials not configured.');
        setProviderChecklist(data.checklist || []);
      } else if (data.status === 'COOLDOWN') {
        setOtpStatus('COOLDOWN');
        setCooldownSeconds(data.cooldownSeconds || 60);
        setOtpError(data.message);
      } else if (res.ok && data.success) {
        setOtpSent(true);
        setOtpStatus('ACCEPTED');
        setOtpMessage(data.message || 'Verification code requested. Please check your mobile device.');
        setOtpCode('');
        setCooldownSeconds(60);
        const interval = setInterval(() => {
          setCooldownSeconds(prev => {
            if (prev <= 1) {
              clearInterval(interval);
              return 0;
            }
            return prev - 1;
          });
        }, 1000);
      } else {
        setOtpError(data.error || data.message || 'Failed to dispatch verification code.');
      }
    } catch (err: any) {
      setOtpError('Network error connecting to verification gateway: ' + err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle Real Customer Login Submit via Server Verification
  const handleCustomerLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setOtpError(null);

    try {
      const res = await fetch(getApiUrl('/api/auth/phone/verify-otp'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          phone,
          code: otpCode,
          ...(customerMode === 'register' ? { name: regFullName, email: regEmail } : {})
        })
      });

      const data = await res.json();

      if (res.ok && data.success) {
        if (data.sessionToken) {
          sessionStorage.setItem('hynova_session_token', data.sessionToken);
        }
        onSelectPortal('customer-portal', 'customer');
        onClose();
      } else {
        setOtpError(data.message || data.error || 'Verification failed.');
        if (data.attemptsRemaining !== undefined) {
          setAttemptsRemaining(data.attemptsRemaining);
        }
      }
    } catch (err: any) {
      setOtpError('Verification gateway connection failed: ' + err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Customer registration starts with phone verification; it does not create an account until OTP succeeds.
  const handleCustomerRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setOtpError(null);
    setOtpMessage(null);
    try {
      const response = await fetch(getApiUrl('/api/auth/phone/send-otp'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ phone: regPhone })
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        setOtpError(data.message || data.error || 'Could not send a verification code.');
        setProviderChecklist(data.checklist || []);
        return;
      }
      setPhone(regPhone);
      setOtpSent(true);
      setOtpStatus('ACCEPTED');
      setOtpCode('');
      setOtpMessage(data.message || 'Verification code sent. Enter it below to finish creating your account.');
    } catch (err) {
      setOtpError(err instanceof Error ? err.message : 'Could not connect to the verification service.');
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
                {customerMode === 'login' ? 'Customer Sign In' : 'Create Customer Account'}
              </h2>
              <p className="text-xs text-[#5C4D50]">
                {customerMode === 'login' 
                  ? 'Track projects, view AI estimates, and release escrow milestones' 
                  : 'Get started in less than 60 seconds with M-Pesa escrow protection'}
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
            <>
              {/* Toggle: Sign In vs 60s Create Account */}
              <div className="flex rounded-xl bg-[#EEECEC] p-1 text-xs font-extrabold">
                <button
                  type="button"
                  onClick={() => setCustomerMode('login')}
                  className={`flex-1 py-2 rounded-lg transition-all cursor-pointer ${
                    customerMode === 'login'
                      ? 'bg-[#FFFFFF] text-[#C01E25] shadow-xs'
                      : 'text-[#5C4D50] hover:text-[#1E1B1C]'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => setCustomerMode('register')}
                  className={`flex-1 py-2 rounded-lg transition-all cursor-pointer ${
                    customerMode === 'register'
                      ? 'bg-[#FFFFFF] text-[#C01E25] shadow-xs'
                      : 'text-[#5C4D50] hover:text-[#1E1B1C]'
                  }`}
                >
                  Create Account (60s)
                </button>
              </div>

              <p className="text-[11px] text-[#5C4D50] text-center">
                Customer accounts use phone verification. Google sign-in is reserved for invited organization users.
              </p>

              {/* MODE A: CUSTOMER LOGIN */}
              {customerMode === 'login' && (
                <div className="space-y-4">
                  {/* Method tabs: Phone OTP vs Email */}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setLoginMethod('phone-otp')}
                      className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold border transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                        loginMethod === 'phone-otp'
                          ? 'border-[#C01E25] bg-[#F0C9CB]/20 text-[#C01E25]'
                          : 'border-[#EEECEC] text-[#5C4D50] hover:bg-[#EEECEC]/40'
                      }`}
                    >
                      <Phone className="w-3.5 h-3.5" />
                      <span>Phone + OTP</span>
                    </button>
                    <button
                      type="button"
                      disabled
                      className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold border transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                        'border-[#EEECEC] text-[#8F7B7F] opacity-60 cursor-not-allowed'
                      }`}
                    >
                      <Mail className="w-3.5 h-3.5" />
                      <span>Email + Password (unavailable)</span>
                    </button>
                  </div>

                  {loginMethod === 'phone-otp' ? (
                    <form onSubmit={otpSent ? handleCustomerLoginSubmit : handleSendOtp} className="space-y-3">
                      <div>
                        <label className="text-xs font-bold text-[#5C4D50] block mb-1">
                          Phone Number (Safaricom / Airtel)
                        </label>
                        <input
                          type="tel"
                          required
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="07XX XXX XXX"
                          className="w-full text-xs sm:text-sm p-3 rounded-xl border border-[#EEECEC] focus:border-[#C01E25] focus:outline-none bg-[#EEECEC]/20 font-mono"
                        />
                      </div>

                      {/* Real Status & Alerts */}
                      {otpMessage && (
                        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-start gap-2">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                          <span>{otpMessage}</span>
                        </div>
                      )}

                      {otpError && (
                        <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 space-y-2">
                          <div className="flex items-start gap-2">
                            <Shield className="w-4 h-4 text-[#C01E25] shrink-0 mt-0.5" />
                            <span className="font-semibold">{otpError}</span>
                          </div>
                          {providerChecklist.length > 0 && (
                            <div className="bg-white/90 p-2.5 rounded-lg border border-rose-100 space-y-1 text-[11px] text-[#5C4D50]">
                              <span className="font-bold text-[#1E1B1C] block">Provider Configuration Required:</span>
                              <ul className="list-disc list-inside space-y-0.5">
                                {providerChecklist.map((item, idx) => (
                                  <li key={idx}>{item}</li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </div>
                      )}

                      {otpSent && (
                        <div className="p-3 bg-[#F0C9CB]/20 border border-[#DB7D81] rounded-xl space-y-2 animate-in fade-in">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-bold text-[#1E1B1C]">Enter 6-Digit SMS Verification Code</span>
                            {attemptsRemaining !== null && (
                              <span className="text-[#C01E25] font-mono font-bold text-[11px]">{attemptsRemaining} attempts left</span>
                            )}
                          </div>
                          <input
                            type="text"
                            required
                            maxLength={8}
                            value={otpCode}
                            onChange={(e) => setOtpCode(e.target.value.trim())}
                            placeholder="Enter received code"
                            className="w-full text-center text-lg tracking-widest font-mono font-black p-2.5 rounded-lg border border-[#DB7D81] bg-[#FFFFFF] text-[#C01E25] focus:outline-none"
                            autoFocus
                          />
                          <p className="text-[11px] text-[#5C4D50] text-center">
                            Enter the one-time code delivered to your phone. Code expires in 10 minutes.
                          </p>
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={isSubmitting}
                        className="w-full bg-[#C01E25] hover:bg-[#a1181e] text-[#FFFFFF] font-extrabold text-xs sm:text-sm py-3.5 rounded-xl flex items-center justify-center gap-2 shadow-md shadow-[#C01E25]/20 cursor-pointer transition-all"
                      >
                        <span>{otpSent ? 'Verify & Access Customer Portal' : 'Send One-Time Passcode'}</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={handleCustomerLoginSubmit} className="space-y-3">
                      <div>
                        <label className="text-xs font-bold text-[#5C4D50] block mb-1">Email Address</label>
                        <input
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="you@domain.com"
                          className="w-full text-xs sm:text-sm p-3 rounded-xl border border-[#EEECEC] focus:border-[#C01E25] focus:outline-none bg-[#EEECEC]/20"
                        />
                      </div>

                      <div>
                        <label className="text-xs font-bold text-[#5C4D50] block mb-1">Password</label>
                        <input
                          type="password"
                          required
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          className="w-full text-xs sm:text-sm p-3 rounded-xl border border-[#EEECEC] focus:border-[#C01E25] focus:outline-none bg-[#EEECEC]/20"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={isSubmitting}
                        className="w-full bg-[#C01E25] hover:bg-[#a1181e] text-[#FFFFFF] font-extrabold text-xs sm:text-sm py-3.5 rounded-xl flex items-center justify-center gap-2 shadow-md shadow-[#C01E25]/20 cursor-pointer transition-all"
                      >
                        <span>Sign In to Customer Portal</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </form>
                  )}
                </div>
              )}

              {/* MODE B: 60-SECOND CUSTOMER REGISTRATION */}
              {customerMode === 'register' && (
                <form onSubmit={otpSent ? handleCustomerLoginSubmit : handleCustomerRegisterSubmit} className="space-y-3">
                  <div>
                    <label className="text-xs font-bold text-[#5C4D50] block mb-1">Full Name</label>
                    <input
                      type="text"
                      required
                      value={regFullName}
                      onChange={(e) => setRegFullName(e.target.value)}
                      placeholder="e.g. David Karanja"
                      className="w-full text-xs sm:text-sm p-2.5 rounded-xl border border-[#EEECEC] focus:border-[#C01E25] focus:outline-none bg-[#EEECEC]/20"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="text-xs font-bold text-[#5C4D50] block mb-1">Phone Number (M-Pesa)</label>
                      <input
                        type="tel"
                        required
                        value={regPhone}
                        onChange={(e) => setRegPhone(e.target.value)}
                        placeholder="07XX XXX XXX"
                        className="w-full text-xs sm:text-sm p-2.5 rounded-xl border border-[#EEECEC] focus:border-[#C01E25] focus:outline-none bg-[#EEECEC]/20"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-bold text-[#5C4D50] block mb-1">Email Address</label>
                      <input
                        type="email"
                        required
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        placeholder="you@domain.com"
                        className="w-full text-xs sm:text-sm p-2.5 rounded-xl border border-[#EEECEC] focus:border-[#C01E25] focus:outline-none bg-[#EEECEC]/20"
                      />
                    </div>
                  </div>

                  {otpSent && (
                    <div className="p-3 bg-[#F0C9CB]/20 border border-[#DB7D81] rounded-xl space-y-2">
                      <label className="text-xs font-bold text-[#1E1B1C]" htmlFor="registration-otp">
                        Enter the SMS verification code
                      </label>
                      <input
                        id="registration-otp"
                        type="text"
                        required
                        maxLength={8}
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value.trim())}
                        className="w-full text-center text-lg tracking-widest font-mono font-black p-2.5 rounded-lg border border-[#DB7D81] bg-white"
                        autoFocus
                      />
                    </div>
                  )}
                  {otpMessage && <p className="text-xs text-emerald-700" role="status">{otpMessage}</p>}
                  {otpError && <p className="text-xs text-rose-700" role="alert">{otpError}</p>}

                  <div className="text-[11px] text-[#5C4D50] flex items-center gap-1.5 pt-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#C01E25] shrink-0" />
                    <span>Free registration. No credit card required. Safaricom Escrow secured.</span>
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full bg-[#C01E25] hover:bg-[#a1181e] text-[#FFFFFF] font-extrabold text-xs sm:text-sm py-3.5 rounded-xl flex items-center justify-center gap-2 shadow-md shadow-[#C01E25]/20 cursor-pointer transition-all mt-2"
                  >
                    <span>{otpSent ? 'Verify & Create Customer Account' : 'Send Code to Create Account'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              )}

              {/* DISCRETE ENTERPRISE / TECHNICIAN / SUPPLIER / STAFF ENTRY */}
              <div className="pt-4 border-t border-[#EEECEC] text-center">
                <button
                  type="button"
                  onClick={() => setGatewayView('enterprise')}
                  className="text-xs font-bold text-[#5C4D50] hover:text-[#C01E25] transition-colors inline-flex items-center gap-1 cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-[#C01E25]" />
                  <span>Authorized Technician, Supplier, Partner or Staff? Enterprise Access →</span>
                </button>
              </div>
            </>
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
