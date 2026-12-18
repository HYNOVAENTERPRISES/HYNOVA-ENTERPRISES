import { logout } from './services/authService';
import { getApiUrl, getAuthHeaders } from './services/apiConfig';
import React, { useState, useEffect } from 'react';
import { AppView, UserRole } from './types';
import { Navbar } from './components/Navbar';
import { GuidedDiscovery } from './components/GuidedDiscovery';
import { Footer } from './components/Footer';
import { WhatsAppFloatingButton } from './components/WhatsAppFloatingButton';
import { PortalLoginModal } from './components/PortalLoginModal';
import { PrivacyTermsModal } from './components/PrivacyTermsModal';

// Dedicated Views & Portals
import { HomeView } from './components/HomeView';
import { SolutionsView } from './components/SolutionsView';
import { HowItWorksView } from './components/HowItWorksView';
import { AboutView } from './components/AboutView';
import { CustomerPortal } from './components/CustomerPortal';
import { TechnicianPortal } from './components/TechnicianPortal';
import { TechnicianApplication } from './components/TechnicianApplication';
import { SupplierPortal } from './components/SupplierPortal';
import { PartnerPortal } from './components/PartnerPortal';
import { AdminPortal } from './components/AdminPortal';
import { AIAgentOSView } from './components/AIAgentOSView';
import { SecurityArchitectureView } from './components/SecurityArchitectureView';
import { RoadmapView } from './components/RoadmapView';

export default function App() {
  const [currentView, setCurrentView] = useState<AppView>('home');
  const [activeRole, setActiveRole] = useState<UserRole>('customer');
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [selectedCounty, setSelectedCounty] = useState<string>('Nairobi County');

  // Modals
  const [isLoginModalOpen, setIsLoginModalOpen] = useState<boolean>(false);
  const [privacyTermsType, setPrivacyTermsType] = useState<'privacy' | 'terms' | null>(null);

  const [loginMode, setLoginMode] = useState<'login' | 'register'>('login');

  const openLoginModal = (mode: 'login' | 'register' = 'login') => {
    setLoginMode(mode);
    setIsLoginModalOpen(true);
    const target = mode === 'register' ? '/register' : '/login';
    if (window.location.pathname !== target) window.history.pushState({}, '', target);
  };

  const closeLoginModal = () => {
    setIsLoginModalOpen(false);
    if (['/login', '/register'].includes(window.location.pathname)) {
      window.history.pushState({}, '', '/');
    }
  };

  const handleAuthModeChange = (mode: 'login' | 'register') => {
    setLoginMode(mode);
    const target = mode === 'register' ? '/register' : '/login';
    if (window.location.pathname !== target) window.history.pushState({}, '', target);
  };

  useEffect(() => {
    const syncAccountRoute = () => {
      const path = window.location.pathname.replace(/\/+$/, '') || '/';
      if (path === '/login' || path === '/register') {
        setLoginMode(path === '/register' ? 'register' : 'login');
        setIsLoginModalOpen(true);
      } else {
        setIsLoginModalOpen(false);
      }
    };
    syncAccountRoute();
    window.addEventListener('popstate', syncAccountRoute);
    return () => window.removeEventListener('popstate', syncAccountRoute);
  }, []);

  // Scroll to top and keep metadata aligned with the active public journey.
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [currentView]);

  useEffect(() => {
    const metadata: Partial<Record<AppView, { title: string; description: string }>> = {
      home: { title: 'HYNOVA | Property Technical Services in Kenya', description: 'Explore technical services for homes and businesses in Kenya. Request a quote or connect with the HYNOVA technician network.' },
      solutions: { title: 'Property Technical Solutions | HYNOVA Kenya', description: 'Explore CCTV, electrical, networking, access control, solar and property maintenance services for homes and businesses.' },
      'how-it-works': { title: 'How HYNOVA Works | Request Technical Services', description: 'Learn how to request property technical services, review a quotation, confirm your booking and coordinate the work with HYNOVA.' },
      about: { title: 'About HYNOVA | Technical Services and Technician Network', description: 'Learn how HYNOVA connects property owners and businesses with skilled technical professionals through clear scopes and coordinated service.' },
      'technician-apply': { title: 'Join the HYNOVA Technician Network | Apply in Kenya', description: 'Apply to join the HYNOVA technician network. Share your trade skills, experience, service locations and availability.' },
      contact: { title: 'Contact HYNOVA | Property Technical Services Kenya', description: 'Talk to HYNOVA about technical services for your home, property or business, or request a quotation.' }
    };
    const page = metadata[currentView] || { title: 'HYNOVA Enterprises | Property Technical Services in Kenya', description: 'HYNOVA connects property owners and businesses with skilled technical professionals.' };
    document.title = page.title;
    const description = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (description) description.content = page.description;
  }, [currentView]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('payment') !== 'return' || !params.get('reference')) return;
    // Payment return is not proof of identity. Require the existing login flow
    // before opening the customer account and reconciling the payment.
    openLoginModal('login');
  }, []);

  const dashboardForRole = (role: UserRole): AppView => {
    if (role === 'technician') return 'technician-portal';
    if (role === 'admin' || role === 'superadmin') return 'admin-portal';
    if (role === 'staff') return 'staff-portal';
    if (role === 'supplier') return 'supplier-portal';
    if (role === 'partner') return 'partner-portal';
    if (role === 'ai-service') return 'agent-os';
    return 'customer-portal';
  };

  const protectedViews: AppView[] = [
    'customer-portal', 'technician-portal', 'supplier-portal',
    'partner-portal', 'staff-portal', 'admin-portal', 'agent-os', 'security-architecture', 'roadmap'
  ];

  const handleNavigate = (view: AppView) => {
    if (view === 'privacy') {
      setPrivacyTermsType('privacy');
      return;
    }
    if (view === 'terms') {
      setPrivacyTermsType('terms');
      return;
    }
    if (protectedViews.includes(view)) {
      if (!isAuthenticated) {
        openLoginModal('login');
        return;
      }
      if (view === 'security-architecture' || view === 'roadmap') {
        if (activeRole === 'admin' || activeRole === 'superadmin') {
          setCurrentView(view);
        } else {
          setCurrentView(dashboardForRole(activeRole));
        }
        return;
      }
      const allowedDashboard = dashboardForRole(activeRole);
      setCurrentView(view === allowedDashboard ? view : allowedDashboard);
      return;
    }
    setCurrentView(view);
  };

  const handleSelectPortalFromLogin = (view: AppView, role: UserRole) => {
    setActiveRole(role);
    setIsAuthenticated(true);
    setCurrentView(dashboardForRole(role) === view ? view : dashboardForRole(role));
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
    setActiveRole('customer');
    setIsAuthenticated(false);
    setCurrentView('home');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FFFFFF] text-[#1E1B1C] font-sans antialiased selection:bg-[#F0C9CB] selection:text-[#C01E25]">
      {/* Top Navigation */}
      <Navbar
        currentView={currentView}
        onNavigate={handleNavigate}
        selectedCounty={selectedCounty}
        onSelectCounty={setSelectedCounty}
        onOpenLoginModal={openLoginModal}
        isAuthenticated={isAuthenticated}
        authenticatedView={dashboardForRole(activeRole)}
        onOpenContactModal={() => handleNavigate('contact')}
      />

      {/* Main View Router */}
      <main className="flex-grow">
        {currentView === 'home' && (
          <HomeView onNavigate={handleNavigate} />
        )}

        {/* DEDICATED PUBLIC VIEWS */}
        {currentView === 'ai-recommendation' && (
          <GuidedDiscovery initialCounty={selectedCounty} />
        )}

        {currentView === 'solutions' && (
          <SolutionsView
            onNavigate={handleNavigate}
            onSelectSolutionForAI={() => handleNavigate('ai-recommendation')}
          />
        )}

        {currentView === 'how-it-works' && (
          <HowItWorksView
            onNavigate={handleNavigate}
            onOpenAI={() => handleNavigate('ai-recommendation')}
            onSelectPrompt={() => handleNavigate('ai-recommendation')}
          />
        )}

        {currentView === 'about' && (
          <AboutView onNavigate={handleNavigate} />
        )}

        {currentView === 'contact' && (
          <GuidedDiscovery initialCounty={selectedCounty} />
        )}

        {/* ROLE PORTALS (Accessible only after login) */}
        {currentView === 'customer-portal' && (
          <CustomerPortal
            onNavigate={handleNavigate}
            onOpenAI={() => handleNavigate('ai-recommendation')}
            onSignOut={handleSignOut}
          />
        )}

        {currentView === 'technician-apply' && <TechnicianApplication onNavigate={handleNavigate} />}

        {currentView === 'technician-portal' && (
          <TechnicianPortal />
        )}

        {currentView === 'supplier-portal' && (
          <SupplierPortal />
        )}

        {currentView === 'partner-portal' && (
          <PartnerPortal onNavigate={handleNavigate} />
        )}

        {currentView === 'admin-portal' && (
          <AdminPortal onNavigate={handleNavigate} />
        )}

        {currentView === 'agent-os' && (
          <AIAgentOSView onNavigate={handleNavigate} />
        )}

        {currentView === 'security-architecture' && (
          <SecurityArchitectureView
            currentRole={activeRole}
            onSwitchRole={setActiveRole}
            onNavigate={handleNavigate}
          />
        )}

        {currentView === 'roadmap' && (
          <RoadmapView onNavigate={handleNavigate} />
        )}
      </main>

      {/* Global WhatsApp Floating Button */}
      <WhatsAppFloatingButton />

      {/* Public visitors are guided through one clear enquiry flow; internal AI remains inside authorized portals. */}

      {/* Global Footer (Strictly essential customer links, no exposed operational backends) */}
      <Footer
        onNavigate={handleNavigate}
        onOpenLoginModal={() => setIsLoginModalOpen(true)}
        onOpenContactModal={() => handleNavigate('contact')}
        onOpenPrivacyModal={(type) => setPrivacyTermsType(type)}
      />

      {/* Single Customer Login & Enterprise Gateway Modal */}
      <PortalLoginModal
        isOpen={isLoginModalOpen}
        onClose={closeLoginModal}
        onSelectPortal={handleSelectPortalFromLogin}
        currentRole={activeRole}
        onNavigate={handleNavigate}
        initialMode={loginMode}
        onAuthModeChange={handleAuthModeChange}
      />

      {/* Privacy Policy & Terms of Service Modal */}
      <PrivacyTermsModal
        isOpen={privacyTermsType !== null}
        onClose={() => setPrivacyTermsType(null)}
        type={privacyTermsType || 'privacy'}
      />


    </div>
  );
}
