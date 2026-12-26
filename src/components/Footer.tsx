import React from 'react';
import { Phone, Mail, MapPin, ShieldCheck } from 'lucide-react';
import { AppView } from '../types';
import { HynovaLogo } from './HynovaLogo';

interface FooterProps {
  onNavigate: (view: AppView) => void;
  onOpenLoginModal: () => void;
  onOpenContactModal?: () => void;
  onOpenPrivacyModal?: (type: 'privacy' | 'terms') => void;
}

export const Footer: React.FC<FooterProps> = ({
  onNavigate,
  onOpenLoginModal,
  onOpenContactModal,
  onOpenPrivacyModal,
}) => {
  const handleContactClick = () => {
    if (onOpenContactModal) {
      onOpenContactModal();
    } else {
      onNavigate('contact');
    }
  };

  const handlePrivacyClick = (type: 'privacy' | 'terms') => {
    if (onOpenPrivacyModal) {
      onOpenPrivacyModal(type);
    } else {
      onNavigate(type);
    }
  };

  return (
    <footer className="bg-[#FFFFFF] border-t border-[#EEECEC] pt-14 pb-10 text-[#1E1B1C]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        
        {/* Main Footer Row */}
        <div className="flex flex-col md:flex-row items-start justify-between gap-8 pb-12 border-b border-[#EEECEC]">
          
          {/* Brand Column */}
          <div className="space-y-4 max-w-sm">
            <HynovaLogo variant="horizontal" size="md" />
            <p className="text-xs text-[#5C4D50] leading-relaxed">
              Smart security and technology solutions for homes, apartments, businesses, schools and commercial properties. We design, install and maintain systems that help protect and connect the places that matter.
            </p>
            <div className="space-y-1.5 text-xs text-[#5C4D50]">
              <div className="flex items-center gap-2">
                <Phone className="w-3.5 h-3.5 text-[#BB0D15] shrink-0" />
                <a href="tel:+254727547310" className="hover:text-[#BB0D15] transition-colors font-bold">
                  0727 547 310
                </a>
              </div>
              <div className="flex items-center gap-2">
                <Mail className="w-3.5 h-3.5 text-[#BB0D15] shrink-0" />
                <a href="mailto:info@hynovaenterprises.com" className="hover:text-[#BB0D15] transition-colors">
                  info@hynovaenterprises.com
                </a>
              </div>
              <div className="flex items-center gap-2">
                <MapPin className="w-3.5 h-3.5 text-[#BB0D15] shrink-0" />
                <span>Nairobi, Kenya • Service availability confirmed by location</span>
              </div>
            </div>
          </div>

          {/* Public customer navigation */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-6 sm:gap-8 text-sm font-bold text-[#5C4D50]">
            <button
              onClick={() => onNavigate('technician-apply')}
              className="hover:text-[#BB0D15] transition-colors cursor-pointer"
            >
              Join HYNOVA
            </button>

            <button
              onClick={() => onNavigate('about')}
              className="hover:text-[#BB0D15] transition-colors cursor-pointer"
            >
              About
            </button>
            <button
              onClick={() => onNavigate('our-story')}
              className="hover:text-[#BB0D15] transition-colors cursor-pointer"
            >
              Our Story
            </button>

            <button
              onClick={() => onNavigate('solutions')}
              className="hover:text-[#BB0D15] transition-colors cursor-pointer"
            >
              Solutions
            </button>

            <button
              onClick={() => onNavigate('resources')}
              className="hover:text-[#BB0D15] transition-colors cursor-pointer"
            >
              Resources
            </button>

            <button
              onClick={() => handlePrivacyClick('privacy')}
              className="hover:text-[#BB0D15] transition-colors cursor-pointer"
            >
              Privacy Policy
            </button>

            <button
              onClick={() => handlePrivacyClick('terms')}
              className="hover:text-[#BB0D15] transition-colors cursor-pointer"
            >
              Terms
            </button>

            <button
              onClick={handleContactClick}
              className="hover:text-[#BB0D15] transition-colors cursor-pointer"
            >
              Request a Quote
            </button>

          </div>
        </div>

        {/* Bottom bar */}
        <div className="pt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#5C4D50]">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-[#1E1B1C]">© {new Date().getFullYear()} HYNOVA ENTERPRISES LTD.</span>
            <span>All Rights Reserved.</span>
          </div>

          <div className="flex items-center gap-4 text-xs">
            <span className="text-[#BB0D15] font-semibold">LIMITLESS ACCESS</span>
            <span>•</span>
            <span>Smart security &amp; technology solutions</span>
          </div>
        </div>
      </div>
    </footer>
  );
};
