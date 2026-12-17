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

export default function App() {
  const [currentView, setCurrentView] = useState<AppView>('home');
  const [activeRole, setActiveRole] = useState<UserRole>('customer');
  const [selectedCounty, setSelectedCounty] = useState<string>('Nairobi County');

  // Modals
  const [isLoginModalOpen, setIsLoginModalOpen] = useState<boolean>(false);
  const [privacyTermsType, setPrivacyTermsType] = useState<'privacy' | 'terms' | null>(null);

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

  const handleNavigate = (view: AppView) => {
    if (view === 'privacy') {
      setPrivacyTermsType('privacy');
      return;
    }
    if (view === 'terms') {
      setPrivacyTermsType('terms');
      return;
    }
    setCurrentView(view);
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
    setActiveRole('customer');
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
        onOpenLoginModal={() => setIsLoginModalOpen(true)}
        onOpenContactModal={() => handleNavigate('contact')}
        onOpenSiteSurveyModal={() => handleNavigate('home')}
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

        {currentView === 'technician-apply' && <TechnicianApplication />}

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
        onClose={() => setIsLoginModalOpen(false)}
        onSelectPortal={handleSelectPortalFromLogin}
        currentRole={activeRole}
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
