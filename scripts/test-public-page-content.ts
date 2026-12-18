import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');
const home = read('src/components/HomeView.tsx');
const solutions = read('src/components/SolutionsView.tsx');
const how = read('src/components/HowItWorksView.tsx');
const about = read('src/components/AboutView.tsx');
const navbar = read('src/components/Navbar.tsx');
const app = read('src/App.tsx');
const technician = read('src/components/TechnicianApplication.tsx');

const required: Array<[string, string, string]> = [
  ['Home headline', home, 'Your Property. Trusted Technicians. One Reliable Connection.'],
  ['Solutions headline', solutions, 'Technical Solutions for Every Property.'],
  ['About headline', about, 'Making Reliable Technical Services Easier to Access.'],
  ['Home CTA', home, 'GET A QUOTE'],
  ['Home secondary CTA', home, 'EXPLORE OUR SERVICES'],
  ['Home category', home, 'HYNOVA HOME'],
  ['Business category', home, 'HYNOVA BUSINESS'],
  ['Diaspora property section', solutions, 'Manage Your Property from Anywhere.'],
  ['Get a Quote navigation', navbar, "{ label: 'Get a Quote', view: 'ai-recommendation' }"],
  ['Guided enquiry route retained', app, "{currentView === 'ai-recommendation' && (\n          <GuidedDiscovery initialCounty={selectedCounty} />"],
];
for (const [name, source, value] of required) {
  if (!source.includes(value)) throw new Error('Missing approved public-page content: ' + name);
}
for (const [name, value] of [
  ['How it works first step', 'Tell Us What You Need.'],
  ['How it works second step', 'Receive Your Quote.'],
  ['How it works third step', 'Confirm Your Booking.'],
  ['How it works fourth step', 'Get It Done.'],
]) if (!how.includes(value)) throw new Error('Missing customer journey step: ' + name);

if (/12[- ]Step Customer Journey|12 Operational Milestones|Step \\$\\{s\\.step\\} of 12/.test(how)) {
  throw new Error('The old 12-step operational journey is still present.');
}
if (how.includes('technician_payout') || how.includes('platform_fee') || how.includes('approvedHours')) {
  throw new Error('Internal compensation or operational data is exposed on How It Works.');
}
if (!navbar.includes("{ label: 'Solutions', view: 'solutions' }") ||
    !navbar.includes("{ label: 'How It Works', view: 'how-it-works' }") ||
    !navbar.includes("{ label: 'About', view: 'about' }") ||
    !navbar.includes("{ label: 'Join HYNOVA', view: 'technician-apply' }")) {
  throw new Error('Required public navigation link is missing.');
}

for (const [name, value] of [
  ['Technician welcome headline', 'Join the HYNOVA Technician Network.'],
  ['Progress indicator', 'role="progressbar"'],
  ['Personal information step', 'Personal information'],
  ['Location step', 'Where are you based?'],
  ['Trade-specific expertise', 'tradeGroups'],
  ['Conditional qualification fields', "selectedTrades.some(x=>x==='Electrical & solar')"],
  ['Availability step', 'Availability and work preferences'],
  ['Tools and equipment step', 'Tools and equipment'],
  ['Review step', 'Review your application'],
  ['Existing application endpoint', '/api/technician-applications'],
  ['Existing application confirmation', 'PENDING REVIEW'],
  ['Back navigation', 'const goBack='],
  ['Forward navigation', 'const goNext='],
  ['Learn how it works action', 'Learn how HYNOVA works'],
]) if (!technician.includes(value)) throw new Error('Missing technician application journey feature: ' + name);
if (!technician.includes('form.specialties.length===0') || !technician.includes('form.experienceSummary.trim().length<20')) {
  throw new Error('Technician application required-field validation is incomplete.');
}
if (navbar.includes('Pin Location for Site Survey') || navbar.includes('mobile-header-ai-cta')) {
  throw new Error('A dead or duplicate public navigation CTA remains.');
}


const authApi = read('functions/api/[[path]].ts');
const loginModal = read('src/components/PortalLoginModal.tsx');
for (const [name, source, value] of [
  ['Discreet login remains available', navbar, '<span>Login</span>'],
  ['Signed-in header uses account dashboard', navbar, 'onNavigate(authenticatedView)'],
  ['Signed-in header no longer forces admin', navbar, "onNavigate('admin-portal')"],
  ['Role-aware customer dashboard', app, "return 'customer-portal'"],
  ['Role-aware technician dashboard', app, "return 'technician-portal'"],
  ['Role-aware administrator dashboard', app, "return 'admin-portal'"],
  ['Portal navigation requires verified sign-in', app, 'if (!isAuthenticated)'],
  ['Backend session binds Firebase identity', authApi, 'u.firebase_uid = ?'],
  ['Backend derives role from active membership', authApi, "tm.status = 'active'"],
  ['Backend strips caller-supplied role headers', authApi, 'sanitizedHeaders.delete(header)'],
  ['Backend authenticates protected APIs', authApi, 'const requireAuth ='],
  ['Customer-only payment permission', authApi, 'Only the invoice owner can initiate payment.'],
  ['Customer-only address permission', authApi, 'Addresses are only available to the customer who owns them.'],
  ['Server-issued role controls portal redirect', loginModal, 'const role = data.tenant?.role || (data.platformAdmin ? \'ADMIN\' : \'\')'],
  ['Technician portal is assigned by server role', loginModal, "TECHNICIAN: { view: 'technician-portal', role: 'technician' }"],
  ['Customer portal is assigned by server role', loginModal, "CUSTOMER: { view: 'customer-portal', role: 'customer' }"],
]) {
  const shouldBeAbsent = name === 'Signed-in header no longer forces admin';
  if (shouldBeAbsent ? source.includes(value) : !source.includes(value)) {
    throw new Error('Authentication and account-access regression: ' + name);
  }
}
if (!authApi.includes("['OWNER','ADMIN','SALES','OPERATIONS','DISPATCH','EXECUTIVE','FINANCE']") ||
    !authApi.includes("Project workflow access is restricted to authorized HYNOVA staff.")) {
  throw new Error('Backend operations endpoints are missing their staff-role authorization check.');
}


const worksheetRoute = authApi.slice(
  authApi.indexOf("if (method === 'GET' && path === '/api/sheets/worksheets')"),
  authApi.indexOf("if (method === 'POST' && path === '/api/sheets/customer/register')")
);
if (!worksheetRoute.includes("['OWNER', 'ADMIN', 'SALES', 'DISPATCH', 'OPERATIONS', 'FINANCE', 'EXECUTIVE']") ||
    worksheetRoute.includes("'TECHNICIAN'") || worksheetRoute.includes("'SUPPLIER'") || worksheetRoute.includes("'PARTNER'")) {
  throw new Error('Technicians, suppliers and partners must not receive organization-wide worksheet data.');
}
const authService = read('src/services/authService.ts');
const viteConfig = read('vite.config.ts');
for (const [name, source, value] of [
  ['Customer registration uses existing Firebase identity', loginModal, 'createCustomerEmailAccount'],
  ['Google customer registration uses the customer endpoint', loginModal, '/api/auth/customer/register'],
  ['Customer email/password login', authService, 'signInWithEmailAndPassword'],
  ['Customer email verification', authService, 'sendEmailVerification'],
  ['Customer password recovery', authService, 'sendPasswordResetEmail'],
  ['Preview Firebase project must be isolated', viteConfig, 'Preview builds require an isolated Firebase project.'],
  ['Preview build checks all Firebase client variables', viteConfig, 'missingPreviewFirebaseKeys'],

  ['Customer account creation requires verified email', authApi, 'claims.email_verified !== true'],
  ['Customer registration assigns the server-side customer role', authApi, "'CUSTOMER'"],
  ['Customer registration creates a customer tenant', authApi, "tenant_type, name, status, created_at"],
  ['Customer registration creates a server session', authApi, 'createSession(env, user.user_id, membership.tenant_id)'],
  ['Customer registration validates phone ownership', authApi, 'That phone number is already linked to another account.'],
  ['Registration cannot choose its own role', authApi, "VALUES (?, ?, 'CUSTOMER', 'active', ?)"],
  ['Technician invitation requires approved application', authApi, 'Technician access requires an approved HYNOVA technician application.'],
  ['Technician onboarding checks application approval', authApi, "application.status !== 'APPROVED'"],
  ['Manual technician creation cannot activate a technician', authApi, "status: 'Onboarding'"],

  ['Technician applicants are sent to the dedicated application', loginModal, "onNavigate?.('technician-apply')"],
  ['Direct login URL opens account access', app, "path === '/login'"],
  ['Direct registration URL opens account access', app, "path === '/register'"],
  ['Registration tab updates the browser route', loginModal, "onAuthModeChange?.('register')"],
  ['Login tab updates the browser route', loginModal, "onAuthModeChange?.('login')"],
  ['Email login is available', loginModal, 'handleCustomerEmailLogin'],
  ['Forgot password is available', loginModal, 'handleCustomerPasswordReset'],
  ['Customer email registration requires verification', loginModal, 'Verify your email using the link we sent'],

]) {
  if (!source.includes(value)) throw new Error('Customer registration and role policy regression: ' + name);
}
const technicianApplyHandler = loginModal.slice(
  loginModal.indexOf('const handleTechApplySubmit'),
  loginModal.indexOf('// Supplier access is invitation-controlled')
);
if (technicianApplyHandler.includes("onSelectPortal('technician-portal'")) {
  throw new Error('A technician application must never grant technician portal access.');
}
const supplierApplyHandler = loginModal.slice(
  loginModal.indexOf('const handleSupApplySubmit'),
  loginModal.indexOf('return (')
);
if (supplierApplyHandler.includes("onSelectPortal('supplier-portal'")) {
  throw new Error('A supplier application must never grant supplier portal access.');
}

console.log('Approved HYNOVA public-page content, technician journey, navigation, customer registration and authentication boundary regression checks passed.');
