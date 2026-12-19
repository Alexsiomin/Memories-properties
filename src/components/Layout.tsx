import { useEffect, Suspense, useRef } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import Masthead, { MobileBottomNav } from '@/components/Masthead';
import AuthModal from '@/components/AuthModal';
// import GoogleOneTapPrompt from '@/components/GoogleOneTapPrompt';
import EnquiryLauncher from '@/components/EnquiryLauncher';
import { useAuth } from '@/hooks/use-auth';

import SiteFooter from '@/components/SiteFooter';
import { useScrollReveal } from '@/hooks/use-scroll-reveal';
import { usePageView } from '@/hooks/use-page-view';
import { trackReferralOnce } from '@/lib/visitor-journey';
import { PropertyHeaderProvider } from '@/lib/property-header';

const Layout = () => {
  const ref = useScrollReveal<HTMLDivElement>();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  usePageView();
  useEffect(() => { trackReferralOnce(); }, []);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [pathname]);

  // Google sign-in temporarily disabled — listing click interceptor removed.

  const isHeroRoute = pathname === '/' || pathname === '/about' || pathname === '/advisory' || pathname === '/sell' || pathname === '/our-expertise' || pathname === '/project-buyer-faqs' || pathname === '/project-expertise' || pathname.startsWith('/locations/') || pathname.startsWith('/properties/region/');
  const isDevPage = pathname.startsWith('/developments') || pathname.startsWith('/sold-projects');
  // Only development/sold DETAIL pages have a full-bleed hero (and only on mobile).
  // Listing pages never have a hero, so they always need the spacer.
  const isDevDetail = /^\/(developments|sold-projects)\/.+/.test(pathname);
  const isDevListing = isDevPage && !isDevDetail;
  const isPropertyDetail = /^\/properties\/[^/]+$/.test(pathname);

  return (
    <PropertyHeaderProvider>
      <div ref={ref} className="min-h-screen flex flex-col bg-background text-foreground">
        <Masthead />
        {/* Spacer for fixed header on non-hero routes */}
        {!isHeroRoute && !isDevPage && !isPropertyDetail && <div aria-hidden className="h-16 md:h-20" />}
        {/* Dev listing pages have no hero at any size */}
        {isDevListing && <div aria-hidden className="h-16 md:h-20" />}
        {/* Dev detail pages bleed the hero behind the header on mobile only */}
        {isDevDetail && <div aria-hidden className="hidden md:block h-20" />}
        {/* Property detail pages bleed the hero behind the header on mobile only */}
        {isPropertyDetail && <div aria-hidden className="hidden md:block h-20" />}
        <main key={pathname} className="animate-page-in flex-grow">
          <Suspense fallback={null}>
            <Outlet />
          </Suspense>
        </main>
        {!pathname.startsWith('/admin') && pathname !== '/account' && <SiteFooter />}
        {!/^\/properties\/[^/]+$/.test(pathname) && <MobileBottomNav />}
        <AuthModal />
        {/* {!pathname.startsWith('/admin') && <GoogleOneTapPrompt />} */}
        {!pathname.startsWith('/admin') && <EnquiryLauncher />}
      </div>
    </PropertyHeaderProvider>
  );
};

export default Layout;
