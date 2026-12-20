import { useEffect, useLayoutEffect, Suspense, useRef, useState } from 'react';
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

  // Footer reveal effect (as on marshallwhite.com.au): the footer is pinned
  // to the bottom of the viewport behind the page, and only becomes visible
  // once the page content above it has scrolled past — like a curtain lifting
  // to reveal it. The spacer below mirrors the footer's real height so the
  // page has room to scroll that far; it's re-measured whenever the footer's
  // own height changes (viewport resize, mobile accordion open/close, etc).
  const footerRef = useRef<HTMLDivElement>(null);
  const [footerHeight, setFooterHeight] = useState(0);

  useLayoutEffect(() => {
    const el = footerRef.current;
    if (!el) return;
    const measure = () => setFooterHeight(el.getBoundingClientRect().height);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [pathname]);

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
  const showFooter = !pathname.startsWith('/admin') && pathname !== '/account';

  return (
    <PropertyHeaderProvider>
      <div ref={ref} className="min-h-screen flex flex-col text-foreground">
        <div className="relative z-10 flex flex-col flex-grow bg-background">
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
        </div>
        {/* Reveal spacer: deliberately outside the opaque wrapper above, so this
            stretch of the page has no background painted over it and the fixed
            footer shows through as you scroll into it. The footer itself is NOT
            given a negative z-index (that broke click/tap hit-testing on its
            links and buttons: a negative-z descendant loses hit-testing not just
            to its intended sibling but to any plain, non-positioned ancestor box
            that happens to cover the same screen region, e.g. this component's
            own root div or the app's #root mount). Instead the opaque wrapper
            above gets an explicit z-10 so it still visually covers the footer
            while both are in normal document flow; the footer, left with a
            non-negative stacking level, naturally wins hit-testing in the
            uncovered (spacer) area without any pointer-events workarounds.
            Desktop (sm+) only: a `position: fixed` element's visible slice of
            the viewport never changes with scroll, so on phones the footer's
            own content (accordion + brand + legal) is routinely taller than
            the screen, which would leave its top rows permanently off-screen
            with no way to scroll to them. Below `sm` the footer stays in
            normal flow instead, exactly as before this effect was added, so
            every row is reachable by ordinary scrolling. */}
        {showFooter && <div aria-hidden className="hidden sm:block pointer-events-none" style={{ height: footerHeight }} />}
        {showFooter && (
          <div ref={footerRef} className="sm:fixed sm:inset-x-0 sm:bottom-0">
            <SiteFooter />
          </div>
        )}
        {!/^\/properties\/[^/]+$/.test(pathname) && <MobileBottomNav />}
        <AuthModal />
        {/* {!pathname.startsWith('/admin') && <GoogleOneTapPrompt />} */}
        {!pathname.startsWith('/admin') && <EnquiryLauncher />}
      </div>
    </PropertyHeaderProvider>
  );
};

export default Layout;
