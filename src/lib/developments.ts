/**
 * Helpers for grouping individual property/unit rows into "developments".
 *
 * A development is identified purely by the project name, which is the part of
 * the listing title BEFORE the first " - " separator. For example:
 *   "Agnades Village - Villa No. 1"  ->  project "Agnades Village"
 *   "AKAKIA RESIDENCES - 101"        ->  project "AKAKIA RESIDENCES"
 *
 * Only available, for-sale units are considered (anything not marked sold).
 */

export type UnitRow = {
  id: string;
  slug: string | null;
  title: string;
  location: string | null;
  category: string | null;
  price: string | null;
  price_value: number | null;
  beds: number | null;
  baths: number | null;
  status: string | null;
  listing_type: string | null;
  cover_image: string | null;
  images: string[] | null;
  internal_area?: string | null;
  size?: string | null;
  covered_verandas?: string | null;
  tags?: string[] | null;
  lot_size?: string | null;
  parking_spaces?: number | null;
  latitude?: number | null;
  longitude?: number | null;
  floor_plans?: { url: string; label: string }[] | null;
  created_at?: string | null;
  project_name?: string | null;
};

export type Development = {
  name: string;
  slug: string;
  units: UnitRow[];
  unitCount: number;
  minPrice: number | null;
  maxPrice: number | null;
  minBeds: number | null;
  maxBeds: number | null;
  minBaths: number | null;
  maxBaths: number | null;
  categories: string[];
  location: string | null;
  cover: string | null;
  /** Earliest created_at among the project's units — when it was first listed. */
  createdAt: string | null;
};

/** Extract the project name from a unit title. */
export function projectName(title?: string | null): string {
  if (!title) return '';
  const idx = title.indexOf(' - ');
  return (idx === -1 ? title : title.slice(0, idx)).trim();
}

/**
 * Stable grouping key for a unit's project. Prefers the real `project_name`
 * database column (set for projects created since that column was added) over
 * parsing it out of the title string, which is fragile — e.g. a unit titled
 * "Velaro - Velaro" or a project whose name itself contains " - " can parse
 * incorrectly. Falls back to title-parsing for older rows saved before
 * project_name existed.
 */
export function projectGroupKey(row: { project_name?: string | null; title?: string | null }): string {
  return row.project_name?.trim() || projectName(row.title);
}

/** Extract the lot/unit label from a unit title (part after " - "). */
export function unitLabel(title?: string | null): string {
  if (!title) return '';
  const idx = title.indexOf(' - ');
  return (idx === -1 ? title : title.slice(idx + 3)).trim();
}

/** Slugify a project name for use in a URL. */
export function projectSlug(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Build a development URL slug from its stable name and location, e.g.
 * "agios-theodoros-villas-paphos". Deliberately does NOT include unit count
 * or price — those change whenever a unit sells or a price is adjusted,
 * which would silently break any link already shared or indexed. The name
 * and location are effectively permanent for a given project.
 */
export function developmentSlug(name: string, location: string | null): string {
  const namePart = projectSlug(name);
  const loc = (location ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return loc ? `${namePart}-${loc}` : namePart;
}

/** True when a unit is genuinely sold (not merely reserved / under offer). */
export function isSold(u: { status: string | null }): boolean {
  return /\bsold\b/i.test(u.status ?? '');
}

/** True when a unit is reserved / under offer (held, but not yet sold). */
export function isReserved(u: { status: string | null }): boolean {
  return /reserved|under offer/i.test(u.status ?? '');
}

/** True when a unit is an available, for-sale listing (not sold, not reserved). */
export function isAvailableForSale(u: { status: string | null; listing_type: string | null }): boolean {
  return (u.listing_type ?? 'sale') === 'sale' && !isSold(u) && !isReserved(u);
}

/** Format a numeric EUR value, e.g. 215000 -> "€215,000". */
export function formatEur(n: number | null): string {
  if (n == null || !Number.isFinite(n) || n <= 0) return '';
  return `€${Math.round(n).toLocaleString('en-US')}`;
}

/**
 * Distinct photos across a development's units, for a card-level mini
 * gallery (left/right flip-through) — separate from `cover`, which is just
 * the single first-available image used as a static fallback. Prefers each
 * unit's cover_image first, then its other images, in unit order, and stops
 * once `limit` unique photos are collected.
 */
export function developmentGallery(d: Development, limit = 8): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const u of d.units) {
    const candidates = [u.cover_image, ...(u.images ?? [])].filter((x): x is string => !!x);
    for (const img of candidates) {
      if (seen.has(img)) continue;
      seen.add(img);
      out.push(img);
      if (out.length >= limit) return out;
    }
  }
  return out;
}

/**
 * Group unit rows into developments.
 * - Default: only available, for-sale units.
 * - { sold: true }: only developments where EVERY unit is sold (fully sold-out).
 * - { all: true }: every unit regardless of status (sold ones still grouped).
 */
// Category data is entered inconsistently in the admin (e.g. "Villa" vs
// "Villas"), so these are normalized to one canonical singular form before
// being compared — otherwise a project where every unit is actually a villa
// could look like it has two different categories, and incorrectly show as
// a "Mix development".
const CATEGORY_ALIASES: Record<string, string> = {
  apartment: 'Apartment',
  apartments: 'Apartment',
  villa: 'Villa',
  villas: 'Villa',
  plot: 'Land / Plot',
  plots: 'Land / Plot',
  land: 'Land / Plot',
  'land / plot': 'Land / Plot',
  'boutique hotel': 'Hotel',
  hotel: 'Hotel',
  maisonette: 'Maisonette',
  maisonettes: 'Maisonette',
};

function normalizeCategory(category: string | null | undefined): string {
  const trimmed = (category ?? '').trim();
  return CATEGORY_ALIASES[trimmed.toLowerCase()] ?? trimmed;
}

const PLURAL_OVERRIDES: Record<string, string> = {
  'Land / Plot': 'Land / Plots',
};

/** "Villa" -> "Villas", "Apartment" -> "Apartments", etc. */
export function pluralizeCategory(category: string): string {
  return PLURAL_OVERRIDES[category] ?? (category.endsWith('s') ? category : `${category}s`);
}

/**
 * The display label for a project's category: the pluralized category name
 * if every unit shares one (normalized) category, or "Mix development" if
 * the project genuinely contains more than one kind of unit.
 */
export function developmentCategoryLabel(categories: string[]): string {
  if (categories.length === 0) return '';
  if (categories.length === 1) return pluralizeCategory(categories[0]);
  return 'Mix development';
}

export function buildDevelopments(rows: UnitRow[], opts?: { sold?: boolean; all?: boolean }): Development[] {
  // For sold mode we need every unit of a project to judge "fully sold", so
  // group all units first and filter afterwards.
  const map = new Map<string, UnitRow[]>();
  for (const row of rows) {
    const keep = opts?.all || opts?.sold
      ? true
      // Active list: keep everything not yet sold (available + reserved) so a
      // project only leaves once every unit is genuinely sold.
      : ((row.listing_type ?? 'sale') === 'sale' && !isSold(row));
    if (!keep) continue;
    const name = projectGroupKey(row);
    if (!name) continue;
    const list = map.get(name) ?? [];
    list.push(row);
    map.set(name, list);
  }

  const developments: Development[] = [];
  for (const [name, allUnits] of map) {
    // In sold mode, only keep projects where every unit is sold.
    if (opts?.sold && !allUnits.every((u) => isSold(u))) continue;
    const units = allUnits;
    const prices = units.map((u) => u.price_value).filter((v): v is number => v != null && v > 0);
    const beds = units.map((u) => u.beds).filter((v): v is number => v != null && v > 0);
    const baths = units.map((u) => u.baths).filter((v): v is number => v != null && v > 0);
    const categories = Array.from(new Set(units.map((u) => normalizeCategory(u.category)).filter(Boolean)));
    const cover = units.find((u) => u.cover_image)?.cover_image
      ?? units.find((u) => u.images && u.images.length)?.images?.[0]
      ?? null;
    const unitCount = units.length;
    const minPrice = prices.length ? Math.min(...prices) : null;
    const createdTimes = units
      .map((u) => (u.created_at ? new Date(u.created_at).getTime() : null))
      .filter((v): v is number => v != null && !Number.isNaN(v));
    const createdAt = createdTimes.length ? new Date(Math.min(...createdTimes)).toISOString() : null;
    const location = (() => {
      const raw = units.find((u) => u.location)?.location ?? null;
      if (!raw) return null;
      const idx = raw.indexOf(' · ');
      return idx === -1 ? raw : raw.slice(0, idx).trim();
    })();
    developments.push({
      name,
      slug: developmentSlug(name, location),
      units,
      unitCount,
      minPrice,
      maxPrice: prices.length ? Math.max(...prices) : null,
      minBeds: beds.length ? Math.min(...beds) : null,
      maxBeds: beds.length ? Math.max(...beds) : null,
      minBaths: baths.length ? Math.min(...baths) : null,
      maxBaths: baths.length ? Math.max(...baths) : null,
      categories,
      location,
      cover,
      createdAt,
    });
  }

  // Guarantee unique slugs: if two developments produce the same slug, append a
  // short deterministic suffix derived from the project name so every project
  // has its own reachable URL. Sort by name first so the suffixing is stable.
  developments.sort((a, b) => a.name.localeCompare(b.name));
  const slugCounts = new Map<string, number>();
  for (const d of developments) {
    const base = d.slug;
    const seen = slugCounts.get(base) ?? 0;
    slugCounts.set(base, seen + 1);
    if (seen > 0) {
      const suffix = projectSlug(d.name).slice(0, 12) || `d${seen}`;
      d.slug = `${base}-${suffix}`;
      // In the extremely unlikely case the suffixed slug still collides, add an index.
      if ((slugCounts.get(d.slug) ?? 0) > 0) d.slug = `${d.slug}-${seen}`;
      slugCounts.set(d.slug, (slugCounts.get(d.slug) ?? 0) + 1);
    }
  }

  // Largest developments first, then alphabetical.
  developments.sort((a, b) => b.unitCount - a.unitCount || a.name.localeCompare(b.name));
  return developments;
}

export type SoldStats = {
  total: number;
  sold: number;
  available: number;
  pct: number;
  soldValue: number;
};

/**
 * Compute sold progress per project from ALL unit rows.
 * Returns a map keyed by project name.
 */
export function soldStatsByProject(rows: UnitRow[]): Map<string, SoldStats> {
  const map = new Map<string, UnitRow[]>();
  for (const row of rows) {
    const name = projectGroupKey(row);
    if (!name) continue;
    const list = map.get(name) ?? [];
    list.push(row);
    map.set(name, list);
  }
  const out = new Map<string, SoldStats>();
  for (const [name, units] of map) {
    const total = units.length;
    const soldUnits = units.filter((u) => isSold(u));
    const sold = soldUnits.length;
    const soldValue = soldUnits.reduce((sum, u) => sum + (u.price_value ?? 0), 0);
    out.set(name, {
      total,
      sold,
      available: total - sold,
      pct: total ? Math.round((sold / total) * 100) : 0,
      soldValue,
    });
  }
  return out;
}

/** Render a bed range, e.g. "1–3 bedrooms" or "3 bedrooms". */
export function bedRange(d: Development): string {
  if (d.minBeds == null) return '';
  if (d.minBeds === d.maxBeds) return `${d.minBeds} bedroom${d.minBeds === 1 ? '' : 's'}`;
  return `${d.minBeds}–${d.maxBeds} bedrooms`;
}

/** Render a bath range, e.g. "1–3 bathrooms" or "3 bathrooms". */
export function bathRange(d: Development): string {
  if (d.minBaths == null) return '';
  if (d.minBaths === d.maxBaths) return `${d.minBaths} bathroom${d.minBaths === 1 ? '' : 's'}`;
  return `${d.minBaths}–${d.maxBaths} bathrooms`;
}

/** Render a short bed range, e.g. "1-3 Beds" or "3 Beds". */
export function bedRangeShort(d: Development): string {
  if (d.minBeds == null) return '';
  if (d.minBeds === d.maxBeds) return `${d.minBeds} Bed${d.minBeds === 1 ? '' : 's'}`;
  return `${d.minBeds}-${d.maxBeds} Beds`;
}

/** Render a short bath range, e.g. "1-3 Baths" or "3 Baths". */
export function bathRangeShort(d: Development): string {
  if (d.minBaths == null) return '';
  if (d.minBaths === d.maxBaths) return `${d.minBaths} Bath${d.minBaths === 1 ? '' : 's'}`;
  return `${d.minBaths}-${d.maxBaths} Baths`;
}

const parseAreaNum = (s: string | null | undefined): number | null => {
  if (!s) return null;
  const n = parseFloat(s.replace(/[^\d.]/g, ''));
  return isNaN(n) ? null : n;
};

/** Compute a total covered area range for a development's units. */
export function totalCoveredAreaRange(units: UnitRow[]): string | null {
  const areas: number[] = [];
  for (const u of units) {
    const internal = parseAreaNum(u.internal_area);
    const covered = parseAreaNum(u.covered_verandas);
    const total = (internal ?? 0) + (covered ?? 0);
    if (total > 0) { areas.push(total); continue; }
    const rawSize = parseAreaNum(u.size);
    if (rawSize != null) areas.push(rawSize);
  }
  if (!areas.length) return null;
  const min = Math.min(...areas);
  const max = Math.max(...areas);
  if (min === max) return `${min.toFixed(2).replace(/\.00$/, '')} m²`;
  return `${min.toFixed(2).replace(/\.00$/, '')}–${max.toFixed(2).replace(/\.00$/, '')} m²`;
}

/** Render a price range, e.g. "€215,000 – €1.3M". */
export function priceRange(d: Development): string {
  if (d.minPrice == null) return '';
  if (d.minPrice === d.maxPrice) return formatEur(d.minPrice);
  return `${formatEur(d.minPrice)} – ${formatEur(d.maxPrice)}`;
}
