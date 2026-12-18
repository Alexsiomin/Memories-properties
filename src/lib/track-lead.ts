// Fires a GA4 conversion event for a successful lead-generating form
// submission (contact page, property enquiry, tour request). Safe to call
// even if gtag hasn't loaded yet or the user has an ad blocker — it's a
// no-op in that case. Uses GA4's standard "generate_lead" event name so it
// shows up pre-recognized in GA4 rather than needing a custom definition.
export function trackLead(leadType: string, extra?: Record<string, string | number | null>) {
  try {
    (window as any).gtag?.('event', 'generate_lead', {
      lead_type: leadType,
      ...extra,
    });
  } catch {
    /* analytics must never break the actual form submission */
  }
}
