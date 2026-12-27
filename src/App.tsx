import { logout } from './services/authService';
import { getApiUrl, getAuthHeaders } from './services/apiConfig';
import React, { useState, useEffect, useLayoutEffect } from 'react';
import { AppView, UserRole } from './types';
import { Navbar } from './components/Navbar';
import { HomeView } from './components/HomeView';
import { GuidedDiscovery } from './components/GuidedDiscovery';
import { TechnicianApplication } from './components/TechnicianApplication';
import { Footer } from './components/Footer';
import { WhatsAppFloatingButton } from './components/WhatsAppFloatingButton';
import { PortalLoginModal } from './components/PortalLoginModal';
import { ContactModal } from './components/ContactModal';
import { PrivacyTermsModal } from './components/PrivacyTermsModal';
import { SiteSurveyModal } from './components/SiteSurveyModal';

// Dedicated Views & Portals
import { SolutionsView } from './components/SolutionsView';
import { HowItWorksView } from './components/HowItWorksView';
import { AboutView } from './components/AboutView';
import { ContactView } from './components/ContactView';
import { CustomerPortal } from './components/CustomerPortal';
import { TechnicianPortal } from './components/TechnicianPortal';
import { SupplierPortal } from './components/SupplierPortal';
import { PartnerPortal } from './components/PartnerPortal';
import { AdminPortal } from './components/AdminPortal';
import { FounderDashboard } from './components/FounderDashboard';
import { StaffPortal } from './components/StaffPortal';
import { AIEcosystemChat } from './components/AIEcosystemChat';
import { AIAgentOSView } from './components/AIAgentOSView';
import { ResourcesView, resourceArticles } from './components/ResourcesView';
import { applySeoMetadata } from './services/seo';
import { ResourceArticleView } from './components/ResourceArticleView';
import { ApartmentSecurityMaintenanceView } from './components/ApartmentSecurityMaintenanceView';

const publicViewPaths: Partial<Record<AppView, string>> = {
  home: '/',
  solutions: '/solutions/',
  'how-it-works': '/how-it-works/',
  about: '/about/',
  contact: '/contact/',
  'technician-apply': '/join/',
  resources: '/resources/',
  'security-maintenance': '/apartment-security-system-maintenance-nairobi/',
};

const getPublicViewFromPath = (pathname: string): AppView => {
  const path = pathname.replace(/\/$/, '') || '/';
  if (path === '/resources') return 'resources';
  if (path === '/apartment-security-system-maintenance-nairobi') return 'security-maintenance';
  if (path.startsWith('/resources/')) return 'resource-article';
  const match = Object.entries(publicViewPaths).find(([, route]) => (route || '/').replace(/\/$/, '') === path);
  return (match?.[0] as AppView | undefined) || 'home';
};

const getInitialPublicView = (): AppView => getPublicViewFromPath(window.location.pathname);

class StaffPortalErrorBoundary extends React.Component<{children:React.ReactNode},{hasError:boolean}> {
  state = { hasError: false };
  static getDerivedStateFromError() { return { hasError: true }; }
  componentDidCatch(error:Error, info:React.ErrorInfo) {
    console.error('HYNOVA staff portal render failure:', error, info.componentStack);
  }
  render() {
    if (this.state.hasError) return <section className="mx-auto my-10 max-w-3xl rounded-2xl border border-[#E7E1E1] bg-white p-6 text-[#2D2D2D] shadow-sm"><p className="text-xs font-extrabold uppercase tracking-[.16em] text-[#BB0D15]">HYNOVA staff workspace</p><h1 className="mt-2 text-xl font-black">We could not open your workspace</h1><p className="mt-2 text-sm leading-6 text-[#625B5B]">Your sign-in may still be valid. The portal encountered a display error. Reload the workspace to try again; your saved customer and enquiry records are not affected by this display issue.</p><button onClick={() => window.location.reload()} className="mt-5 rounded-xl bg-[#BB0D15] px-5 py-3 text-sm font-bold text-white">Reload workspace</button></section>;
    return this.props.children;
  }
}

export default function App() {
  const [currentView, setCurrentView] = useState<AppView>(getInitialPublicView);
  const [resourceSlug, setResourceSlug] = useState<string>(() => window.location.pathname.split('/').filter(Boolean)[1] || '');
  const [activeRole, setActiveRole] = useState<UserRole>('customer');
  const [selectedCounty, setSelectedCounty] = useState<string>('Nairobi County');
  const [quickPrompt, setQuickPrompt] = useState<string>('');
  const [aiWidgetExpanded, setAiWidgetExpanded] = useState<boolean>(false);
  const [crmLeads, setCrmLeads] = useState<any[]>([]);
  const isOperationsSubdomain = window.location.hostname.toLowerCase() === 'operations.hynovaenterprises.com' || new URLSearchParams(window.location.search).get('portal') === 'staff';

  // Modals
  const [isLoginModalOpen, setIsLoginModalOpen] = useState<boolean>(false);
  const [isContactModalOpen, setIsContactModalOpen] = useState<boolean>(false);
  const [isSiteSurveyModalOpen, setIsSiteSurveyModalOpen] = useState<boolean>(false);
  const [privacyTermsType, setPrivacyTermsType] = useState<'privacy' | 'terms' | null>(null);

  // The SEO generator places a crawlable fallback beside (not inside) #root.
  // Remove that fallback only after React has committed the real page, so createRoot()
  // cannot erase prerendered HTML before the application is ready.
  useLayoutEffect(() => {
    document.getElementById('seo-prerendered')?.remove();
  }, []);

  // Keep public URLs shareable and support browser back/forward navigation.
  useEffect(() => {
    const syncPath = () => {
      const path = window.location.pathname.replace(/\/$/, '');
      setCurrentView(getPublicViewFromPath(path));
      if (path.startsWith('/resources/')) setResourceSlug(path.split('/').filter(Boolean)[1] || '');
      else setResourceSlug('');
    };
    window.addEventListener('popstate', syncPath);
    return () => window.removeEventListener('popstate', syncPath);
  }, []);

  // Keep search metadata aligned with the active public page.
  useEffect(() => {
    const article = resourceArticles.find((item) => item.slug === resourceSlug);
    applySeoMetadata(currentView, resourceSlug, article);
  }, [currentView, resourceSlug]);

  // Scroll to top on view change
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [currentView]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('payment') !== 'return' || !params.get('reference')) return;
    setActiveRole('customer');
    setCurrentView('customer-portal');
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const isOperationsSubdomain = window.location.hostname.toLowerCase() === 'operations.hynovaenterprises.com';
    if (isOperationsSubdomain || params.get('portal') === 'staff') setIsLoginModalOpen(true);
  }, []);

  const handleNavigate = (view: AppView) => {
    if (view === 'privacy') {
      setPrivacyTermsType('privacy');
      return;
    }
    if (view === 'terms') {
      setPrivacyTermsType('terms');
      return;
    }
    const publicPath = publicViewPaths[view];
    if (publicPath) {
      window.history.pushState({}, '', publicPath);
      setResourceSlug('');
    } else if (currentView === 'resources' || currentView === 'resource-article' || currentView === 'security-maintenance') {
      window.history.pushState({}, '', '/');
      setResourceSlug('');
    }
    setCurrentView(view);
  };

  const handleOpenResourceArticle = (slug: string) => {
    window.history.pushState({}, '', `/resources/${slug}/`);
    setResourceSlug(slug);
    setCurrentView('resource-article');
  };

  const handleQuickPrompt = (prompt: string) => {
    setQuickPrompt(prompt);
    setAiWidgetExpanded(true);
  };

  const handleScrollToWidget = () => {
    setAiWidgetExpanded(true);
    const el = document.getElementById('ai-recommendation-section');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    } else {
      setCurrentView('home');
      setTimeout(() => {
        setAiWidgetExpanded(true);
        document.getElementById('ai-recommendation-section')?.scrollIntoView({ behavior: 'smooth' });
      }, 100);
    }
  };

  const handleLeadCaptured = (lead: any) => {
    setCrmLeads((prev) => [lead, ...prev]);
  };

  const handleSelectPortalFromLogin = (view: AppView, role: UserRole) => {
    setActiveRole(role);
    setCurrentView(view);
  };

  const handleSignOut = async () => {
    try {
      await fetch(getApiUrl('/api/auth/logout'), {
        method: 'POST',
        credentials: 'include',
        headers: await getAuthHeaders()
      });
      sessionStorage.removeItem('hynova_session_token');
      await logout();
    } catch (e) {
      // Continue cleanup on error
    }
    const shouldReturnToStaffSignIn = activeRole === 'staff' || activeRole === 'admin' || activeRole === 'superadmin';
    setActiveRole('customer');
    setCurrentView('home');
    if (shouldReturnToStaffSignIn && !isOperationsSubdomain) { window.location.assign('https://operations.hynovaenterprises.com/'); return; }
    if (isOperationsSubdomain) setIsLoginModalOpen(true);
  };

  return (
    <div className={`min-h-screen flex flex-col bg-[#FFFFFF] text-[#1E1B1C] font-sans antialiased selection:bg-[#F0C9CB] selection:text-[#C01E25] ${isOperationsSubdomain || currentView === "staff-portal" || currentView === "admin-portal" ? "staff-workspace-root" : ""}`}>
      {/* Top Navigation */}
      {!isOperationsSubdomain && <Navbar
        currentView={currentView}
        onNavigate={handleNavigate}
        selectedCounty={selectedCounty}
        onSelectCounty={setSelectedCounty}
        onOpenLoginModal={() => setIsLoginModalOpen(true)}
        isAuthenticated={false}
        authenticatedView="home"
        onOpenContactModal={() => setIsContactModalOpen(true)}
        onOpenSiteSurveyModal={() => setIsSiteSurveyModalOpen(true)}
      />}

      {/* Main View Router */}
      <main className="flex-grow">
        {currentView === 'home' && !isOperationsSubdomain && <HomeView onNavigate={handleNavigate} />}

        {/* DEDICATED PUBLIC VIEWS */}
        {currentView === 'ai-recommendation' && <GuidedDiscovery initialCounty={selectedCounty} />}
        {currentView === 'technician-apply' && <TechnicianApplication onNavigate={handleNavigate} />}

        {currentView === 'solutions' && (
          <SolutionsView
            onNavigate={handleNavigate}
            onSelectSolutionForAI={(solTitle) => {
              setQuickPrompt(`AI Assessment for ${solTitle} in ${selectedCounty}`);
            }}
          />
        )}

        {currentView === 'how-it-works' && (
          <HowItWorksView
            onNavigate={handleNavigate}
            onOpenAI={() => handleNavigate('ai-recommendation')}
            onSelectPrompt={(prompt) => {
              setQuickPrompt(prompt);
              handleNavigate('ai-recommendation');
            }}
          />
        )}

        {currentView === 'about' && (
          <AboutView onNavigate={handleNavigate} />
        )}

        {currentView === 'security-maintenance' && <ApartmentSecurityMaintenanceView onNavigate={handleNavigate} />}
        {currentView === 'resources' && <ResourcesView onOpenArticle={handleOpenResourceArticle} />}
        {currentView === 'resource-article' && <ResourceArticleView slug={resourceSlug} onNavigate={handleNavigate} onOpenArticle={handleOpenResourceArticle} />}

        {currentView === 'contact' && (
          <ContactView 
            onNavigate={handleNavigate} 
            onOpenAI={() => handleNavigate('ai-recommendation')}
          />
        )}

        {/* ROLE PORTALS (Accessible only after login) */}
        {currentView === 'customer-portal' && (
          <CustomerPortal
            onNavigate={handleNavigate}
            onOpenAI={() => handleNavigate('ai-recommendation')}
            onSignOut={handleSignOut}
          />
        )}

        {currentView === 'technician-portal' && (
          <TechnicianPortal />
        )}

        {currentView === 'supplier-portal' && (
          <SupplierPortal />
        )}

        {currentView === 'partner-portal' && (
          <PartnerPortal onNavigate={handleNavigate} />
        )}

        {currentView === 'staff-portal' && (
          <StaffPortalErrorBoundary><StaffPortal onSignOut={handleSignOut} /></StaffPortalErrorBoundary>
        )}

        {currentView === 'founder-dashboard' && (
          <FounderDashboard onSignOut={handleSignOut} />
        )}

        {currentView === 'admin-portal' && (
          <AdminPortal onNavigate={handleNavigate} onSignOut={handleSignOut} />
        )}

        {currentView === 'agent-os' && (
          <AIAgentOSView onNavigate={handleNavigate} />
        )}
      </main>

      {/* Global WhatsApp Floating Button */}
      {!isOperationsSubdomain && <WhatsAppFloatingButton />}

      {/* Persistent AI Technology Advisor */}
      {!isOperationsSubdomain && <AIEcosystemChat />}

      {/* Global Footer (Strictly essential customer links, no exposed operational backends) */}
      {!isOperationsSubdomain && <Footer
        onNavigate={handleNavigate}
        onOpenLoginModal={() => setIsLoginModalOpen(true)}
        onOpenContactModal={() => setIsContactModalOpen(true)}
        onOpenPrivacyModal={(type) => setPrivacyTermsType(type)}
      />}

      {/* Single Customer Login & Enterprise Gateway Modal */}
      <PortalLoginModal
        isOpen={isLoginModalOpen}
        onClose={() => setIsLoginModalOpen(false)}
        onSelectPortal={handleSelectPortalFromLogin}
        currentRole={activeRole}
      />

      {/* Contact Modal */}
      <ContactModal
        isOpen={isContactModalOpen}
        onClose={() => setIsContactModalOpen(false)}
      />

      {/* Privacy Policy & Terms of Service Modal */}
      <PrivacyTermsModal
        isOpen={privacyTermsType !== null}
        onClose={() => setPrivacyTermsType(null)}
        type={privacyTermsType || 'privacy'}
      />

      {/* Direct Site Survey Booking Modal with Google Maps Pinning */}
      <SiteSurveyModal
        isOpen={isSiteSurveyModalOpen}
        onClose={() => setIsSiteSurveyModalOpen(false)}
        initialCounty={selectedCounty}
        initialInterest="Physical Verification & BOM Survey"
      />
    </div>
  );
}
