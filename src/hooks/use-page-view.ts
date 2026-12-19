import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { getSessionId, getSessionUtm } from '@/lib/session-id';

/**
 * Records a page view on every route change. Failures are silently ignored —
 * tracking must never break the page.
 */
export function usePageView() {
  const { pathname } = useLocation();

  useEffect(() => {
    // Don't track admin pages.
    if (pathname.startsWith('/admin')) return;

    let cancelled = false;
    const slugMatch =
      pathname.match(/^\/properties\/(?!region\/)([^/]+)\/?$/) ||
      pathname.match(/^\/developments\/([^/]+)\/?$/);
    const property_slug = slugMatch ? slugMatch[1] : null;
    const utm = getSessionUtm();

    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (cancelled) return;
      await supabase.from('page_views').insert({
        path: pathname,
        property_slug,
        title: document.title || null,
        referrer: document.referrer || null,
        session_id: getSessionId(),
        user_id: user?.id ?? null,
        utm_source: utm.utm_source,
        utm_medium: utm.utm_medium,
        utm_campaign: utm.utm_campaign,
      });
    })();

    return () => { cancelled = true; };
  }, [pathname]);
}
