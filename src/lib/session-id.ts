/**
 * Stable per-browser session id used to group anonymous page views, and to
 * join a later submitted lead (enquiry/tour/contact) back to the anonymous
 * browsing session that produced it. Shared by usePageView() and every
 * lead-capture form so they all tag rows with the same id.
 */
export function getSessionId(): string {
  try {
    const key = 'mp_session_id';
    let id = localStorage.getItem(key);
    if (!id) {
      id = (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`);
      localStorage.setItem(key, id);
    }
    return id;
  } catch {
    return 'anonymous';
  }
}

import { supabase } from '@/integrations/supabase/client';

type SessionUtm = { utm_source: string | null; utm_medium: string | null; utm_campaign: string | null };

/**
 * First-touch UTM capture for this browser session: if the current URL
 * carries utm_* params, record them once (sessionStorage) and reuse them for
 * every page view and lead this session, even on pages deeper into the site
 * that don't carry the params themselves. Independent of the cookie-consent
 * gated journey tracker in visitor-journey.ts (page_views already isn't
 * consent-gated) — this just needs to tag our own traffic-source stats.
 */
export function getSessionUtm(): SessionUtm {
  const empty: SessionUtm = { utm_source: null, utm_medium: null, utm_campaign: null };
  try {
    const key = 'mp_session_utm';
    const params = new URLSearchParams(window.location.search);
    if (params.has('utm_source') || params.has('utm_medium') || params.has('utm_campaign')) {
      const fresh: SessionUtm = {
        utm_source: params.get('utm_source'),
        utm_medium: params.get('utm_medium'),
        utm_campaign: params.get('utm_campaign'),
      };
      sessionStorage.setItem(key, JSON.stringify(fresh));
      return fresh;
    }
    const stored = sessionStorage.getItem(key);
    return stored ? (JSON.parse(stored) as SessionUtm) : empty;
  } catch {
    return empty;
  }
}

/**
 * Call once right after a sign-in/sign-up. Attaches this browser's earlier
 * anonymous page views (recorded before the visitor logged in, same
 * session_id, still unclaimed) to their account, so admin can see a lead's
 * full journey instead of just what happened after they logged in. Guarded
 * to run once per browser session — repeated calls would just no-op anyway
 * (nothing left to claim) but this avoids the redundant request.
 */
export async function claimAnonymousPageViews(userId: string): Promise<void> {
  try {
    const guardKey = 'mp_session_stitched';
    if (sessionStorage.getItem(guardKey)) return;
    sessionStorage.setItem(guardKey, '1');
    await supabase
      .from('page_views')
      .update({ user_id: userId })
      .eq('session_id', getSessionId())
      .is('user_id', null);
  } catch {
    /* best-effort only */
  }
}
