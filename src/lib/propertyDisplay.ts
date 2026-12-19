import { supabase } from '@/integrations/supabase/client';

/**
 * Developer ids flagged `hide_project_name = true` — their branding can't be
 * shown publicly, on the grouped Projects pages or on individual listings.
 * Call once per page load and pass the result to maskBrandedProperty.
 */
export async function getHiddenDeveloperIds(): Promise<Set<string>> {
  const { data } = await supabase.from('developers').select('id').eq('hide_project_name', true);
  return new Set((data ?? []).map((d: { id: string }) => d.id));
}

/**
 * Public display helpers for property listings.
 *
 * Project/developer titles are stored in the database with the project name
 * prefixed, e.g. "Pearl Park Residences - Apartment No. 104 / Block 2".
 * On public-facing pages we hide the project name and show only the unit
 * reference, e.g. "Apartment No. 104 / Block 2".
 *
 * The full title (with project name) is kept in the database and used in
 * admin/internal views.
 */
export function publicTitle(title?: string | null): string {
  if (!title) return '';
  const idx = title.indexOf(' - ');
  if (idx === -1) return title;
  return title.slice(idx + 3).trim() || title;
}

type LocationInput = {
  location?: string | null;
  city?: string | null;
  region?: string | null;
  district?: string | null;
};

/**
 * Hide project/development names that are stored after the location separator.
 * Public pages should show only the real place/district, never the project name.
 */
export function publicLocation(input: LocationInput): string {
  const rawParts = (input.location ?? '').split('·').map((part) => part.trim()).filter(Boolean);
  const baseLocation = (input.city || rawParts[0] || '').split(',')[0].trim();
  if (!baseLocation) return '';

  const region = input.region?.trim();
  const district = input.district?.trim();
  const secondPart = rawParts[1];
  const hiddenProjectPart = secondPart && region && district &&
    region.toLowerCase() === district.toLowerCase() &&
    secondPart.toLowerCase() !== region.toLowerCase()
    ? secondPart.toLowerCase()
    : undefined;
  const secondary = [district, region].find((part) => {
    if (!part) return false;
    const normalized = part.toLowerCase();
    return normalized !== baseLocation.toLowerCase() && normalized !== hiddenProjectPart;
  });

  return [baseLocation, secondary].filter(Boolean).join(' · ');
}

/**
 * Return a clean, human-friendly reference code for a property.
 * Valid stored codes (3 letters + 5 digits) are kept; anything else
 * (including legacy/garbage values) is normalised to a stable MEM##### code
 * derived from the property id.
 */
export function displayReference(referenceCode?: string | null, id?: string | null): string {
  const raw = (referenceCode || '').trim();
  if (/^[A-Za-z]{3}\d{5}$/.test(raw)) return raw.toUpperCase();

  const hex = (id || '').replace(/-/g, '').slice(0, 12) || '0';
  const number = (parseInt(hex, 16) % 100000).toString().padStart(5, '0');
  return `MEM${number}`;
}

/**
 * Some developer XML feeds carry a brand/project name that, per our agency
 * agreement, we're not permitted to advertise publicly — and unlike our own
 * manually-entered "ProjectName - Unit" convention, these feeds bake the
 * brand into the raw title/location/description in all sorts of ways (no
 * separator at all, an en-dash instead of a hyphen, the brand as the whole
 * title, the brand named outright in the feed's own marketing description,
 * etc.), so stripping a prefix off the text isn't reliable enough. For a
 * property whose developer is flagged `hide_project_name` in the `developers`
 * table, this replaces the title/location outright with a generic, brand-free
 * description built from structural fields, and drops the free-text
 * description entirely (the page's own auto-generated summary sentence,
 * built from structural fields, still shows), before anything downstream
 * (publicTitle/publicLocation included) ever sees the raw text.
 *
 * Call this right after fetching rows from `properties`, passing the set of
 * developer ids that have `hide_project_name = true`.
 */
export function maskBrandedProperty<
  T extends {
    title?: string | null;
    location?: string | null;
    category?: string | null;
    beds?: number | null;
    reference_code?: string | null;
    id?: string | null;
    developer_id?: string | null;
    description?: string | null;
  },
>(row: T, hiddenDeveloperIds: Set<string>): T {
  if (!row.developer_id || !hiddenDeveloperIds.has(row.developer_id)) return row;
  const bedsPart = row.beds ? `${row.beds} Bed ` : '';
  const cat = (row.category || 'Property').trim().replace(/s$/i, '') || 'Property';
  const ref = displayReference(row.reference_code, row.id);
  return {
    ...row,
    title: `${bedsPart}${cat} (Ref ${ref})`,
    location: (row.location ?? '').split('·')[0].trim() || row.location || '',
    ...('description' in row ? { description: null } : {}),
  } as T;
}

export function publicPrice(
  price?: string | null,
  priceValue?: number | null,
  status?: string | null,
): string {
  if (/reserved/i.test(status ?? '')) return 'Reserved';
  if (/sold|under offer|closed/i.test(status ?? '')) return 'Sold';

  const raw = (price ?? '').trim();
  const abbreviated = raw.match(/^€?\s*([\d,.]+)\s*k$/i);
  if (abbreviated) {
    const value = Number(abbreviated[1].replace(/,/g, '')) * 1000;
    if (Number.isFinite(value) && value > 0) {
      return `€${Math.round(value).toLocaleString('en-US')}`;
    }
  }

  if (raw) return raw;

  if (priceValue != null && Number.isFinite(priceValue) && priceValue > 0) {
    return `€${Math.round(priceValue).toLocaleString('en-US')}`;
  }

  return 'Price on request';
}
