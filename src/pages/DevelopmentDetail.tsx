import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import PropertyMap from '@/components/PropertyMap';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowUpRight, Building2, Calendar, Tag, MapPin, BedDouble, Bath, ChevronLeft, ChevronRight, Home as HomeIcon, Ruler, Layers, X, ZoomIn } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { fetchAllRows } from '@/lib/fetchAllRows';
import SEO from '@/components/SEO';
import Thumbnail from '@/components/Thumbnail';
import ListingGallery from '@/components/ListingGallery';
import TourDialog, { type TourProperty } from '@/components/TourDialog';
import EnquiryDialog, { type EnquiryProperty } from '@/components/EnquiryDialog';
import { publicPrice, publicTitle, getHiddenDeveloperIds } from '@/lib/propertyDisplay';
import { PROPERTY_FEATURE_GROUPS, matchPropertyFeatures } from '@/lib/property-features';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';

import {
  buildDevelopments,
  bedRange,
  bathRange,
  bedRangeShort,
  bathRangeShort,
  developmentCategoryLabel,
  totalCoveredAreaRange,
  priceRange,
  formatEur,
  isSold,
  isReserved,
  soldStatsByProject,
  type Development,
  type UnitRow,
} from '@/lib/developments';
import residential from '@/assets/proj-residential.jpg';

const colHidden = (tags: string[] | null | undefined, key: string) => tags?.includes(`hidden:${key}`);
const parseAreaNum = (s: string | null | undefined): number | null => {
  if (!s) return null;
  const n = parseFloat(String(s).replace(/[^\d.]/g, ''));
  return isNaN(n) ? null : n;
};
const HOUSE_LIKE_CATEGORIES = new Set(['Villa', 'Semi-detached', 'Maisonette']);

/**
 * Total covered area, formula depends on unit type:
 * - Apartments/Studios etc: Internal area + Covered verandas.
 * - Houses (Villa/Semi-detached/Maisonette): Internal area + Covered
 *   verandas + Basement/Semi-basement (whichever is present, or both if
 *   both happen to be filled in) + Storage room. Missing pieces are simply
 *   skipped rather than blocking the calculation.
 * Falls back to the raw `size` field only if nothing could be computed at
 * all — previously this checked `size` FIRST, which returned a stale value
 * identical to internal_area instead of ever actually calculating anything.
 * Matches the same fix already deployed on individual property pages.
 */
const totalAreaValue = (u: UnitRow): string | null => {
  const internal = parseAreaNum(u.internal_area);
  const covered = parseAreaNum(u.covered_verandas);
  let total = (internal ?? 0) + (covered ?? 0);
  let hasAny = internal != null || covered != null;

  if (u.category && HOUSE_LIKE_CATEGORIES.has(u.category)) {
    const basement = parseAreaNum(tagValue(u.tags, /^basement\s+/i));
    const semiBasement = parseAreaNum(tagValue(u.tags, /^semi basement\s+/i));
    const storage = parseAreaNum(tagValue(u.tags, /^storage room\s+/i));
    if (basement != null) { total += basement; hasAny = true; }
    if (semiBasement != null) { total += semiBasement; hasAny = true; }
    if (storage != null) { total += storage; hasAny = true; }
  }

  if (!hasAny || total <= 0) return u.size ?? null;
  return `${total.toFixed(2).replace(/\.00$/, '')} m²`;
};
const tagValue = (tags: string[] | null | undefined, re: RegExp) => {
  const t = tags?.find((x) => re.test(x));
  return t ? t.replace(re, '') : null;
};

const isColumnEmpty = (units: UnitRow[], key: string) => {
  switch (key) {
    case 'internal_area':
      return units.every((u) => !u.internal_area);
    case 'covered_verandas':
      return units.every((u) => !u.covered_verandas);
    case 'uncovered_verandas':
      return units.every((u) => !tagValue(u.tags, /^uncovered verandas?\s+/i));
    case 'basement':
      return units.every((u) => !tagValue(u.tags, /^basement\s+/i));
    case 'storage_room':
      return units.every((u) => !tagValue(u.tags, /^storage room\s+/i));
    case 'roof_garden':
      return units.every((u) => !tagValue(u.tags, /^roof garden\s+/i));
    case 'parking':
      return units.every((u) => !u.parking_spaces);
    case 'covered_parking':
      return units.every((u) => !tagValue(u.tags, /^covered parking\s+/i));
    case 'floor':
      return units.every((u) => !tagValue(u.tags, /^floor level\s+/i));
    case 'baths':
      return units.every((u) => u.baths == null);
    case 'lot_size':
      return units.every((u) => !u.lot_size);
    default:
      return false;
  }
};

const DevelopmentDetail = () => {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const [openTour, setOpenTour] = useState(false);
  const [openEnquiry, setOpenEnquiry] = useState(false);
  const [galleryIndex, setGalleryIndex] = useState(0);
  const [floorPlanOpen, setFloorPlanOpen] = useState(false);
  const [floorPlanIndex, setFloorPlanIndex] = useState(0);
  const [rows, setRows] = useState<UnitRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      // Same exclusion as the Developments list page: a developer flagged
      // hide_project_name never gets a public, named development page.
      const hiddenIds = [...(await getHiddenDeveloperIds())];

      // Paginated for the same reason as Developments.tsx: a single request
      // silently caps out at Supabase's server-configured max row count.
      const data = await fetchAllRows<UnitRow>((from, to) => {
        let q = supabase
          .from('properties')
          .select('id, slug, title, location, category, price, price_value, beds, baths, status, listing_type, cover_image, images, internal_area, size, covered_verandas, tags, lot_size, parking_spaces, latitude, longitude, floor_plans, project_name')
          .not('developer_id', 'is', null);
        if (hiddenIds.length) q = q.not('developer_id', 'in', `(${hiddenIds.join(',')})`);
        return q.order('id', { ascending: true }).range(from, to);
      }).catch(() => []);
      if (!cancelled) {
        setRows(data);
        setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const dev: Development | undefined = useMemo(() => {
    const full = buildDevelopments(rows, { all: true });
    // The listing cards link using slugs built from the DEFAULT (available-only)
    // set, whose unitCount/minPrice — and therefore slug — can differ from the
    // { all: true } build. Match the slug against both so links always resolve,
    // then always return the full development (including sold units).
    const direct = full.find((d) => d.slug === slug);
    if (direct) return direct;
    const fromDefault = buildDevelopments(rows).find((d) => d.slug === slug);
    if (fromDefault) return full.find((d) => d.name === fromDefault.name) ?? fromDefault;
    return undefined;
  }, [rows, slug]);

  const stats = useMemo(() => (dev ? soldStatsByProject(rows).get(dev.name) : undefined), [rows, dev]);

  // Related developments — other active projects, same location first, then
  // the rest, same tiered idea as the "Related Listings" on property pages.
  const relatedSoldStats = useMemo(() => soldStatsByProject(rows), [rows]);
  const relatedDevs: Development[] = useMemo(() => {
    if (!dev) return [];
    const all = buildDevelopments(rows); // available-only, same set as /developments
    const others = all.filter((d) => d.slug !== dev.slug);
    const sameLocation = others.filter((d) => d.location && dev.location && d.location === dev.location);
    const rest = others.filter((d) => !(d.location && dev.location && d.location === dev.location));
    return [...sameLocation, ...rest].slice(0, 8);
  }, [rows, dev]);
  const relatedScrollRef = useRef<HTMLDivElement>(null);
  const [relatedActive, setRelatedActive] = useState(0);

  useEffect(() => {
    const el = relatedScrollRef.current;
    if (!el) return;
    const onScroll = () => {
      const children = Array.from(el.firstElementChild?.children ?? []) as HTMLElement[];
      if (!children.length) return;
      const center = el.scrollLeft + el.clientWidth / 2;
      let best = 0, bestDist = Infinity;
      children.forEach((c, i) => {
        const mid = c.offsetLeft + c.offsetWidth / 2;
        const d = Math.abs(mid - center);
        if (d < bestDist) { bestDist = d; best = i; }
      });
      setRelatedActive(best);
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => el.removeEventListener('scroll', onScroll);
  }, [relatedDevs.length]);
  const publicDevTitle = dev
    ? `${dev.categories[0] ?? 'New homes'} in ${dev.location ?? 'Cyprus'}`
    : 'New homes';

  const units = useMemo(
    () => (dev ? [...dev.units].sort((a, b) => (a.price_value ?? 0) - (b.price_value ?? 0)) : []),
    [dev],
  );

  // Floor plans are shared across every unit in a project (same as photos),
  // so any unit's row carries the same set.
  const floorPlans = useMemo(
    () => units.find((u) => Array.isArray(u.floor_plans) && u.floor_plans.length > 0)?.floor_plans ?? [],
    [units],
  );
  const floorPlanIsPdf = /\.pdf(\?|$)/i.test(floorPlans[0]?.url ?? '');

  // Render the current floor plan PDF page onto a canvas, so it displays
  // inline (crisp, zoomable) instead of relying on the browser's native PDF
  // handling, which is inconsistent across mobile browsers.
  const pdfCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfError, setPdfError] = useState(false);
  const [pdfZoomed, setPdfZoomed] = useState(false);

  useEffect(() => {
    if (!floorPlanOpen) return;
    const current = floorPlans[floorPlanIndex];
    if (!current || !/\.pdf(\?|$)/i.test(current.url)) return;

    let cancelled = false;
    setPdfLoading(true);
    setPdfError(false);
    setPdfZoomed(false);

    (async () => {
      try {
        const pdfjs: any = await import('pdfjs-dist');
        const workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
        pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;

        const res = await fetch(current.url);
        const buf = await res.arrayBuffer();
        const doc = await pdfjs.getDocument({ data: buf }).promise;
        const page = await doc.getPage(1);

        // Scale relative to the actual viewport width and device pixel
        // ratio, capped, so large architectural sheets don't render an
        // oversized canvas that stalls or crashes on mobile devices.
        const baseViewport = page.getViewport({ scale: 1 });
        const containerWidth = Math.min(window.innerWidth, 900);
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const scale = Math.min(
          (containerWidth / baseViewport.width) * dpr * 2, // *2 so zoom-in still looks crisp
          3,
        );
        const viewport = page.getViewport({ scale });
        const canvas = pdfCanvasRef.current;
        if (!canvas || cancelled) { if (!cancelled) { setPdfLoading(false); setPdfError(true); } return; }
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) { setPdfLoading(false); setPdfError(true); return; }

        // Some PDFs (especially complex architectural sheets) can hang
        // indefinitely inside pdf.js's own render call — never resolving or
        // rejecting. Race it against a timeout so the person always lands on
        // a working state (the "open in new tab" fallback) instead of a
        // permanent loading spinner.
        const RENDER_TIMEOUT_MS = 12000;
        await Promise.race([
          page.render({ canvasContext: ctx, viewport }).promise,
          new Promise((_, reject) => setTimeout(() => reject(new Error('pdf render timeout')), RENDER_TIMEOUT_MS)),
        ]);
        if (!cancelled) setPdfLoading(false);
      } catch {
        if (!cancelled) { setPdfLoading(false); setPdfError(true); }
      }
    })();

    return () => { cancelled = true; };
  }, [floorPlanOpen, floorPlanIndex, floorPlans]);

  // Completion date is shared across every unit in the project (same as floor
  // plans and project name). Admin sets it by adding a tag like
  // "completion:Q3 2027" (or just "completion:2027") to any unit in the
  // project — works the same for near-term handovers and projects sold out
  // years ahead of delivery.
  const completionDate = useMemo(() => {
    for (const u of units) {
      const tag = (u.tags ?? []).find((t: string) => /^completion\s*:/i.test(t.trim()));
      if (tag) {
        const value = tag.trim().replace(/^completion\s*:\s*/i, '').trim();
        if (value) return value;
      }
    }
    return null;
  }, [units]);

  useEffect(() => {
    if (!floorPlanOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setFloorPlanOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [floorPlanOpen]);

  const allSold = useMemo(
    () => units.length > 0 && units.every((u) => isSold(u)),
    [units],
  );

  const gallery = useMemo(() => {
    if (!dev) return [residential];
    const images: string[] = [];
    const seen = new Set<string>();
    const add = (src: string | null | undefined) => {
      if (src && !seen.has(src)) { seen.add(src); images.push(src); }
    };
    add(dev.cover);
    for (const u of dev.units) {
      add(u.cover_image);
      if (u.images) u.images.forEach(add);
    }
    const limited = images.slice(0, 25);
    return limited.length ? limited : [residential];
  }, [dev]);

  const totalGallery = gallery.length;
  const galleryImg = gallery[galleryIndex] ?? gallery[0];
  const goPrev = () => setGalleryIndex((i) => (i - 1 + totalGallery) % totalGallery);
  const goNext = () => setGalleryIndex((i) => (i + 1) % totalGallery);

  // Swipe left/right to change photos on mobile, since the thumbnail strip
  // is desktop-only and the chevron buttons are small touch targets.
  const galleryTouchStartX = useRef<number | null>(null);
  const galleryTouchStartY = useRef<number | null>(null);
  const onGalleryTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const t = e.touches[0];
    galleryTouchStartX.current = t.clientX;
    galleryTouchStartY.current = t.clientY;
  };
  const onGalleryTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (galleryTouchStartX.current == null || galleryTouchStartY.current == null) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - galleryTouchStartX.current;
    const dy = t.clientY - galleryTouchStartY.current;
    if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 40) {
      if (dx < 0) goNext(); else goPrev();
    }
    galleryTouchStartX.current = null;
    galleryTouchStartY.current = null;
  };

  if (!loading && !dev) {
    return (
      <section className="container mx-auto px-6 py-24 text-center">
        <p className="text-muted-foreground">This development is no longer available.</p>
        <Link to="/developments" className="text-accent underline mt-4 inline-block">
          Back to developments
        </Link>
      </section>
    );
  }

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://memoriesproperties.com';

  const jsonLd = dev
    ? (() => {
        const devUrl = `${origin}/developments/${dev.slug}`;
        const isLand = dev.categories.some((c) => c.toLowerCase().includes('land'));
        const offerCount = units.filter(
          (u) => !/sold|under offer|reserved/i.test(u.status ?? ''),
        ).length;

        const realEstateListing: Record<string, unknown> = {
          '@context': 'https://schema.org',
          '@type': 'RealEstateListing',
          '@id': `${devUrl}#listing`,
          name: publicDevTitle,
          description: `${publicDevTitle}: ${dev.unitCount} units${
            isLand ? '' : dev.minBeds != null ? ` with ${dev.minBeds}+ beds` : ''
          } available${dev.minPrice != null ? ` from ${formatEur(dev.minPrice)}` : ''}.`,
          url: devUrl,
          image: gallery,
          numberOfItems: dev.unitCount,
          ...(dev.location
            ? { address: { '@type': 'PostalAddress', addressLocality: dev.location } }
            : {}),
          ...(dev.minPrice != null
            ? {
                offers: {
                  '@type': 'AggregateOffer',
                  priceCurrency: 'EUR',
                  lowPrice: dev.minPrice,
                  ...(dev.maxPrice != null ? { highPrice: dev.maxPrice } : {}),
                  offerCount: offerCount || dev.unitCount,
                  availability:
                    offerCount > 0
                      ? 'https://schema.org/InStock'
                      : 'https://schema.org/SoldOut',
                  seller: { '@type': 'Organization', name: 'Memories' },
                },
              }
            : {}),
        };

        const itemList: Record<string, unknown> = {
          '@context': 'https://schema.org',
          '@type': 'ItemList',
          name: `${publicDevTitle} — available units`,
          numberOfItems: units.length,
          itemListElement: units.slice(0, 50).map((u, i) => ({
            '@type': 'ListItem',
            position: i + 1,
            url: `${origin}/properties/${u.slug || u.id}`,
            name: publicTitle(u.title),
          })),
        };

        const breadcrumb: Record<string, unknown> = {
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: `${origin}/` },
            {
              '@type': 'ListItem',
              position: 2,
              name: 'Projects for Sale',
              item: `${origin}/developments`,
            },
            { '@type': 'ListItem', position: 3, name: publicDevTitle, item: devUrl },
          ],
        };

        return [realEstateListing, itemList, breadcrumb];
      })()
    : undefined;

  return (
    <>
      <SEO
        title={
          dev
            ? `New Development in ${dev.location ?? 'Cyprus'}${
                dev.minPrice ? ` - From ${formatEur(dev.minPrice)}` : ''
              }`
            : 'New Homes | Memories'
        }
        description={
          dev
            ? `${dev.name} — a new-build development in ${dev.location ?? 'Cyprus'}. ${
                dev.unitCount
              } unit${dev.unitCount === 1 ? '' : 's'}${
                dev.minPrice ? ` from ${formatEur(dev.minPrice)}` : ''
              }.`
            : 'Explore new homes available for sale.'
        }
        type="article"
        image={dev?.cover ?? undefined}
        jsonLd={jsonLd}
      />




      {/* Gallery + sticky CTA + units table in one grid */}
      {dev && (
        <section className="container mx-auto px-4 md:px-6 2xl:px-8 pt-0 md:pt-8 pb-10 grid grid-cols-1 lg:grid-cols-[1fr_240px] 2xl:grid-cols-[1fr_280px] gap-6 2xl:gap-8 items-start">
          {/* Breadcrumb — below gallery on mobile, above on desktop */}
          <div className="order-2 lg:col-start-1 lg:col-span-2 lg:row-start-1 -mx-4 md:mx-0 px-4 md:px-0 pt-4 md:pt-0 pb-2">
            <Breadcrumb>
              <BreadcrumbList className="text-xs sm:text-sm flex-nowrap overflow-hidden">
                <BreadcrumbItem className="shrink-0">
                  <BreadcrumbLink asChild>
                    <Link to="/">Home</Link>
                  </BreadcrumbLink>
                </BreadcrumbItem>
                <BreadcrumbSeparator className="shrink-0" />
                <BreadcrumbItem className="shrink-0">
                  <BreadcrumbLink asChild>
                    <Link to="/developments">Projects for Sale</Link>
                  </BreadcrumbLink>
                </BreadcrumbItem>
                <BreadcrumbSeparator className="shrink-0" />
                <BreadcrumbItem className="min-w-0">
                  <BreadcrumbPage className="truncate max-w-[140px] sm:max-w-[240px] md:max-w-none">{publicDevTitle}</BreadcrumbPage>
                </BreadcrumbItem>
              </BreadcrumbList>
            </Breadcrumb>
          </div>
          {/* Gallery block — first on mobile, second row on desktop */}
          <div className="order-1 lg:col-start-1 lg:row-start-2 min-w-0">
            <div
              className="relative overflow-hidden bg-muted group -mx-4 md:mx-0 h-[75vh] md:h-auto"
              onTouchStart={onGalleryTouchStart}
              onTouchEnd={onGalleryTouchEnd}
            >
              {allSold && galleryIndex === 0 && (
                <div className="absolute inset-0 z-30 flex items-center justify-center pointer-events-none bg-black/50">
                  <span className="font-montserrat font-extrabold tracking-tight uppercase text-white text-4xl md:text-6xl border-2 border-white px-6 py-3 md:px-10 md:py-5">
                    Sold Out
                  </span>
                </div>
              )}
              <button
                type="button"
                aria-label="View all photos"
                className="block w-full h-full text-left"
              >
                <img
                  src={galleryImg}
                  alt={`${publicDevTitle} — photo ${galleryIndex + 1} of ${totalGallery}`}
                  width={1920}
                  height={1200}
                  loading="eager"
                  decoding="async"
                  // @ts-expect-error - fetchpriority is valid HTML, missing in React types
                  fetchpriority="high"
                  className="w-full h-full md:aspect-[3/2] object-cover"
                />
              </button>

              {/* Gradient + title overlay — mobile only */}
              <div className="absolute inset-0 z-10 flex flex-col justify-end pointer-events-none md:hidden bg-gradient-to-t from-black/70 via-black/20 to-transparent">
                <div className="p-6 pb-10">
                  <p className="font-mono uppercase tracking-[0.08em] font-semibold text-sm text-white/80">New homes</p>
                  <h1 className="font-montserrat font-extrabold tracking-tighter leading-[0.95] mt-1 text-2xl text-white">
                    {publicDevTitle}
                  </h1>
                  {dev?.location && (
                    <p className="mt-1 flex items-center gap-1.5 text-white/80 text-base">
                      <MapPin size={16} /> {dev.location}
                    </p>
                  )}
                </div>
              </div>

              {totalGallery > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="Previous photo"
                    onClick={goPrev}
                    className="absolute left-1 md:left-2 top-1/2 -translate-y-1/2 text-white/90 hover:text-white transition-colors"
                  >
                    <ChevronLeft size={32} />
                  </button>
                  <button
                    type="button"
                    aria-label="Next photo"
                    onClick={goNext}
                    className="absolute right-1 md:right-2 top-1/2 -translate-y-1/2 text-white/90 hover:text-white transition-colors"
                  >
                    <ChevronRight size={32} />
                  </button>

                  <div className="absolute bottom-4 right-4 px-3 py-1 bg-foreground/75 text-background text-xs backdrop-blur z-20">
                    {galleryIndex + 1} / {totalGallery}
                  </div>
                </>
              )}
            </div>

            {/* Thumbnail strip — all photos, scrollable so every image is reachable */}
            {totalGallery > 1 && (
              <div className="mt-3 hidden md:flex gap-3 overflow-x-auto pb-1 no-scrollbar">
                {gallery.map((src, i) => (
                  <button
                    key={src + i}
                    type="button"
                    onClick={() => setGalleryIndex(i)}
                    aria-label={`View photo ${i + 1}`}
                    className={`relative shrink-0 w-[120px] overflow-hidden aspect-[4/3] bg-muted transition-all ${
                      i === galleryIndex ? 'ring-2 ring-accent ring-offset-2 ring-offset-background' : 'opacity-80 hover:opacity-100'
                    }`}
                  >
                    <img src={src} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}

            {floorPlans.length > 0 && (
              <button
                type="button"
                onClick={() => { setFloorPlanIndex(0); setFloorPlanOpen(true); }}
                className="mt-3 w-full btn-cta btn-cta-sm justify-center"
              >
                <Layers size={16} />
                View Floor Plan{floorPlans.length > 1 ? 's' : ''}
              </button>
            )}
          </div>

          {/* Rest of details — below breadcrumb on mobile, third row on desktop */}
          <div className="order-3 lg:col-start-1 lg:row-start-3 min-w-0">
            <div className="pt-8 pb-6 border-b border-foreground/15 hidden md:block">
              <Link to="/developments" className="inline-flex items-center gap-2 text-muted-foreground hover:text-foreground text-sm mb-4">
                <ArrowLeft size={16} /> All new homes
              </Link>
              <div className="flex items-end justify-between gap-8">
                <div className="min-w-0">
                  <p className="label text-accent">New homes</p>
                  <h1 className="font-montserrat font-extrabold tracking-tighter leading-[0.95] mt-2 text-2xl">
                    {publicDevTitle}
                  </h1>
                  {dev && dev.location && (
                    <p className="mt-2 flex items-center gap-1.5 text-muted-foreground text-lg">
                      <MapPin size={16} /> {dev.location}
                    </p>
                  )}
                </div>
                {stats && stats.sold > 0 && (
                  <div className="w-56 shrink-0">
                    <div className="flex items-center justify-between text-sm text-muted-foreground mb-1.5">
                      <span>{stats.sold} of {stats.total} units sold</span>
                      <span>{stats.pct}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-muted overflow-hidden">
                      <div className="h-full bg-accent rounded-full" style={{ width: `${stats.pct}%` }} />
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Key details */}
            <div className="pt-6 grid grid-cols-2 sm:grid-cols-5 gap-3">
              <FactCard icon={<Building2 size={18} />} label="Units" value={`${dev.unitCount}`} size="sm" />
              <FactCard icon={<BedDouble size={18} />} label="Beds" value={dev.minBeds != null ? bedRange(dev) : '—'} />
              <FactCard icon={<Tag size={18} />} label="Price" value={dev.minPrice != null ? (dev.minPrice === dev.maxPrice ? formatEur(dev.minPrice) : `From ${formatEur(dev.minPrice)}`) : '—'} size="lg" />
              <FactCard icon={<HomeIcon size={18} />} label="Type" value={dev.categories[0] ?? '—'} />
              <FactCard icon={<Calendar size={18} />} label="Completion" value={completionDate ?? '—'} size="sm" />
            </div>

            {/* Units table */}
            <div className="mt-10">
              {loading ? (
                <div className="space-y-3">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className="h-16 rounded-xl bg-muted animate-pulse" />
                  ))}
                </div>
              ) : (
                <div className="overflow-x-auto rounded-2xl border border-border">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-muted/60 text-muted-foreground text-left">
                        <th className="px-4 py-3 font-medium w-12">#</th>
                        <th className="px-4 py-3 font-medium">Lots</th>
                        {!colHidden(units[0]?.tags, 'internal_area') && !isColumnEmpty(units, 'internal_area') && <th className="px-4 py-3 font-medium">Internal area</th>}
                        <th className="px-4 py-3 font-medium">Total area</th>
                        {!colHidden(units[0]?.tags, 'covered_verandas') && !isColumnEmpty(units, 'covered_verandas') && <th className="px-4 py-3 font-medium">Covered veranda</th>}
                        {!colHidden(units[0]?.tags, 'uncovered_verandas') && !isColumnEmpty(units, 'uncovered_verandas') && <th className="px-4 py-3 font-medium">Uncovered veranda</th>}
                        {!colHidden(units[0]?.tags, 'basement') && !isColumnEmpty(units, 'basement') && <th className="px-4 py-3 font-medium">Basement</th>}
                        {!colHidden(units[0]?.tags, 'storage_room') && !isColumnEmpty(units, 'storage_room') && <th className="px-4 py-3 font-medium">Storage room</th>}
                        {!colHidden(units[0]?.tags, 'roof_garden') && !isColumnEmpty(units, 'roof_garden') && <th className="px-4 py-3 font-medium">Roof garden</th>}
                        {!colHidden(units[0]?.tags, 'floor') && !isColumnEmpty(units, 'floor') && <th className="px-4 py-3 font-medium">Floor</th>}
                        <th className="px-4 py-3 font-medium">Beds</th>
                        {!colHidden(units[0]?.tags, 'baths') && !isColumnEmpty(units, 'baths') && <th className="px-4 py-3 font-medium">Baths</th>}
                        {!colHidden(units[0]?.tags, 'lot_size') && !isColumnEmpty(units, 'lot_size') && <th className="px-4 py-3 font-medium">Land</th>}
                        {!colHidden(units[0]?.tags, 'parking') && !isColumnEmpty(units, 'parking') && <th className="px-4 py-3 font-medium">Parking</th>}
                        {!colHidden(units[0]?.tags, 'covered_parking') && !isColumnEmpty(units, 'covered_parking') && <th className="px-4 py-3 font-medium">Covered parking</th>}
                        <th className="px-4 py-3 font-medium text-right">Price</th>
                      </tr>
                    </thead>
                    <tbody>
                      {units.map((u: any, index: number) => (
                        <tr
                          key={u.id}
                          className="border-t border-border hover:bg-muted/40 transition-colors cursor-pointer"
                          onClick={() => u.slug && navigate(`/properties/${u.slug}`)}
                        >
                          <td className="px-4 py-4 text-muted-foreground font-medium">{index + 1}</td>
                          <td className="px-4 py-4 font-semibold text-foreground">
                            <span className="inline-flex items-center gap-1.5">
                              {u.category || '—'}
                              {isSold(u) ? (
                                <span className="inline-flex items-center rounded-md bg-foreground/85 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-background">
                                  Sold
                                </span>
                              ) : (
                                <ArrowUpRight size={14} className="text-accent" />
                              )}
                            </span>
                          </td>
                          {!colHidden(u.tags, 'internal_area') && !isColumnEmpty(units, 'internal_area') && <td className="px-4 py-4 text-muted-foreground">{u.internal_area || '—'}</td>}
                          <td className="px-4 py-4 text-muted-foreground">{totalAreaValue(u) || '—'}</td>
                          {!colHidden(u.tags, 'covered_verandas') && !isColumnEmpty(units, 'covered_verandas') && <td className="px-4 py-4 text-muted-foreground">{u.covered_verandas || '—'}</td>}
                          {!colHidden(u.tags, 'uncovered_verandas') && !isColumnEmpty(units, 'uncovered_verandas') && <td className="px-4 py-4 text-muted-foreground">{tagValue(u.tags, /^uncovered verandas?\s+/i) || '—'}</td>}
                          {!colHidden(u.tags, 'basement') && !isColumnEmpty(units, 'basement') && <td className="px-4 py-4 text-muted-foreground">{tagValue(u.tags, /^basement\s+/i) || '—'}</td>}
                          {!colHidden(u.tags, 'storage_room') && !isColumnEmpty(units, 'storage_room') && <td className="px-4 py-4 text-muted-foreground">{tagValue(u.tags, /^storage room\s+/i) || '—'}</td>}
                          {!colHidden(u.tags, 'roof_garden') && !isColumnEmpty(units, 'roof_garden') && <td className="px-4 py-4 text-muted-foreground">{tagValue(u.tags, /^roof garden\s+/i) || '—'}</td>}
                          {!colHidden(u.tags, 'floor') && !isColumnEmpty(units, 'floor') && <td className="px-4 py-4 text-muted-foreground">{tagValue(u.tags, /^floor level\s+/i) || '—'}</td>}
                          <td className="px-4 py-4 text-muted-foreground">{u.beds ?? '—'}</td>
                          {!colHidden(u.tags, 'baths') && !isColumnEmpty(units, 'baths') && <td className="px-4 py-4 text-muted-foreground">{u.baths ?? '—'}</td>}
                          {!colHidden(u.tags, 'lot_size') && !isColumnEmpty(units, 'lot_size') && <td className="px-4 py-4 text-muted-foreground">{u.lot_size || '—'}</td>}
                          {!colHidden(u.tags, 'parking') && !isColumnEmpty(units, 'parking') && <td className="px-4 py-4 text-muted-foreground">{u.parking_spaces ?? '—'}</td>}
                          {!colHidden(u.tags, 'covered_parking') && !isColumnEmpty(units, 'covered_parking') && <td className="px-4 py-4 text-muted-foreground">{tagValue(u.tags, /^covered parking\s+/i) || '—'}</td>}
                          <td className="px-4 py-4 text-right font-semibold text-foreground">
                            {isSold(u) ? (
                              <span className="inline-flex items-center rounded-md bg-foreground/85 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-background">
                                Sold
                              </span>
                            ) : isReserved(u) ? (
                              <span className="inline-flex items-center rounded-md bg-foreground/85 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-background">
                                Reserved
                              </span>
                            ) : (
                              publicPrice(u.price, u.price_value, null)
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Property features — union of tags across every unit in the project */}
              {(() => {
                const allTags = units.flatMap((u: any) => u.tags ?? []);
                const { activeFeatures, extraTags: rawExtraTags } = matchPropertyFeatures(allTags);
                // Drop structural per-unit measurement tags (already shown in the
                // units table above) so they don't clutter "Other features".
                const STRUCTURAL_TAG = /^(covered|uncovered)\s+veranda|^roof garden|^basement|^storage room|^floor level|^covered parking/i;
                const extraTags = Array.from(new Set(
                  rawExtraTags.filter((t) => !STRUCTURAL_TAG.test(t.trim()))
                ));
                if (activeFeatures.size === 0 && extraTags.length === 0) return null;
                return (
                  <div className="mt-10 border border-border bg-card p-6">
                    <h3 className="font-montserrat font-extrabold text-foreground text-xl">Property features</h3>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Features present across this development.
                    </p>
                    <div className="mt-8 space-y-8">
                      {PROPERTY_FEATURE_GROUPS.map((group) => {
                        const activeItems = group.items.filter((f) => activeFeatures.has(f));
                        if (activeItems.length === 0) return null;
                        return (
                          <div key={group.title}>
                            <p className="font-semibold uppercase tracking-wider text-muted-foreground mb-3 text-sm">
                              {group.title}
                            </p>
                            <div className="flex flex-wrap gap-2.5">
                              {activeItems.map((f) => (
                                <span
                                  key={f}
                                  tabIndex={0}
                                  role="listitem"
                                  className="inline-flex items-center px-4 py-2 uppercase tracking-wider text-xs font-bold transition-colors duration-150 cursor-default bg-[#deebff] text-[#151923] border border-[#151923]/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-card"
                                >
                                  {f}
                                </span>
                              ))}
                            </div>
                          </div>
                        );
                      })}

                      {extraTags.length > 0 && (
                        <div>
                          <p className="font-semibold uppercase tracking-wider text-muted-foreground mb-3 text-sm">
                            Other features on this development
                          </p>
                          <div className="flex flex-wrap gap-2.5">
                            {extraTags.map((t) => (
                              <span
                                key={t}
                                tabIndex={0}
                                role="listitem"
                                className="inline-flex items-center px-4 py-2 uppercase tracking-wider text-xs font-bold bg-[#deebff] text-[#151923] border border-[#151923]/15 cursor-default"
                              >
                                {t}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Location map */}
              {(() => {
                const coordUnit = dev.units.find((u) => u.latitude != null && u.longitude != null);
                if (!coordUnit) return null;
                return (
                  <div className="mt-10">
                    <h3 className="text-2xl font-montserrat font-extrabold text-foreground uppercase">Location</h3>
                    <PropertyMap
                      latitude={coordUnit.latitude!}
                      longitude={coordUnit.longitude!}
                      title={publicDevTitle}
                      className="mt-5 w-full h-[350px] overflow-hidden border border-border bg-muted"
                      locked
                      onLockedInteract={() => setOpenEnquiry(true)}
                    />
                  </div>
                );
              })()}
            </div>
          </div>

          {/* RIGHT — Sticky CTA card */}
          <aside className="order-4 lg:col-start-2 lg:col-span-1 lg:row-start-2 lg:row-span-2 lg:self-stretch">
            {/* Sticky wrapper separate from the stretched <aside> above it —
                position:sticky needs room to move within a taller container,
                so the element that sticks must stay its own natural (short)
                height rather than being stretched to match the gallery. */}
            <div className="lg:sticky lg:top-24">
            <div className="border border-border bg-card shadow-sm overflow-hidden">
              <div className="p-6 border-slate-300">
              {allSold ? (
                <>
                  <span className="inline-block font-montserrat font-extrabold uppercase tracking-tight bg-foreground text-background px-3 py-1 text-sm">
                    Sold Out
                  </span>
                  <p className="mt-3 text-lg font-semibold text-foreground">
                    This development is fully sold
                  </p>
                  <p className="mt-1 text-muted-foreground text-base">
                    {[dev.location, `${dev.unitCount} units`].filter(Boolean).join(' | ')}
                  </p>
                  <Link
                    to="/sold-properties"
                    className="btn-cta-solid btn-cta btn-cta-block mt-5"
                  >
                    View sold projects
                  </Link>
                  <Link
                    to="/developments"
                    className="btn-cta btn-cta-block mt-3 text-center leading-snug h-auto py-2.5"
                    style={{ whiteSpace: 'normal' }}
                  >
                    Browse available developments
                  </Link>
                </>
              ) : (
                <>
              <div className="hidden lg:block">
                <p className="font-montserrat font-extrabold text-foreground text-xl sm:text-2xl leading-tight break-words">
                  {dev.minPrice != null ? `From ${formatEur(dev.minPrice)}` : 'Price on request'}
                </p>
                <p className="mt-1 text-muted-foreground flex items-center gap-1.5 text-base">
                  <MapPin size={14} /> {dev.location}
                </p>
              </div>

              <div className="hidden lg:flex flex-wrap items-center justify-center gap-x-2 gap-y-1 mt-5 pb-5 border-b border-border text-muted-foreground text-sm">
                <span className="inline-flex items-center gap-1"><BedDouble size={14} /> {dev.minBeds != null ? bedRange(dev) : '—'}</span>
                <span className="text-muted-foreground/40">·</span>
                <span className="inline-flex items-center gap-1"><Building2 size={14} /> {dev.unitCount} units</span>
              </div>

              {/* Tour scheduler quick-pick */}
              <div className="mt-5">
                <p className="font-montserrat font-extrabold text-foreground mb-2 text-lg whitespace-pre-line">TOUR PROPERTY{"\n"}</p>
                <div className="grid grid-cols-3 gap-1 sm:gap-1.5">
                  {[0, 1, 2].map((i) => {
                    const d = new Date();
                    d.setHours(0, 0, 0, 0);
                    let added = 0;
                    let offset = 0;
                    while (added < 3) {
                      const check = new Date(d);
                      check.setDate(d.getDate() + offset);
                      if (check.getDay() !== 0) {
                        if (added === i) {
                          d.setDate(d.getDate() + offset);
                          break;
                        }
                        added++;
                      }
                      offset++;
                    }
                    return (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setOpenTour(true)}
                        className="flex flex-col items-center justify-center border border-border hover:border-accent hover:text-accent transition-colors text-center py-2 sm:py-2.5"
                      >
                        <p className="text-[0.65rem] sm:text-xs uppercase tracking-wide text-muted-foreground truncate max-w-full px-0.5">
                          {i === 0 ? 'Today' : d.toLocaleDateString(undefined, { weekday: 'short' })}
                        </p>
                        <p className="text-base sm:text-lg font-semibold text-foreground leading-none mt-1">{d.getDate()}</p>
                        <p className="text-[0.65rem] sm:text-xs uppercase text-muted-foreground mt-0.5">
                          {d.toLocaleDateString(undefined, { month: 'short' })}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                onClick={() => setOpenTour(true)}
                className="btn-cta-solid btn-cta btn-cta-block mt-3"
              >
                <Calendar size={16} /> Request a tour
              </button>
              <button
                onClick={() => setOpenEnquiry(true)}
                className="btn-cta btn-cta-block mt-3"
              >
                Contact Agent
              </button>
                </>
              )}
              </div>
            </div>
            </div>
        </aside>
        </section>
      )}

      {/* Related developments — internal linking for SEO, same pattern as
          "Related Listings" on property pages: carousel on mobile/tablet,
          responsive grid on desktop. */}
      {dev && relatedDevs.length > 0 && (
        <section className="container mx-auto px-4 md:px-8 mt-14 pt-10 border-t border-border" aria-labelledby="related-dev-heading">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 id="related-dev-heading" className="font-montserrat font-extrabold text-foreground text-2xl uppercase">
                Related Developments
              </h2>
              <p className="mt-2 text-sm text-muted-foreground">
                {dev.location
                  ? `Other new-build projects in ${dev.location} and beyond.`
                  : 'Other new-build projects curated by Memories.'}
              </p>
            </div>
            <div className="flex lg:hidden items-center gap-2 shrink-0">
              <button
                type="button"
                aria-label="Previous"
                disabled={relatedActive === 0}
                onClick={() => {
                  const el = relatedScrollRef.current;
                  const card = el?.querySelector('a') as HTMLElement | null;
                  const step = card ? card.getBoundingClientRect().width + 24 : (el?.clientWidth ?? 0) * 0.85;
                  el?.scrollBy({ left: -step, behavior: 'smooth' });
                }}
                className="flex h-11 w-11 items-center justify-center rounded-full border border-border bg-background text-foreground shadow-sm transition-all hover:border-[#00101f] hover:bg-[#00101f] hover:text-white hover:shadow-md active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-background disabled:hover:text-foreground disabled:hover:border-border disabled:hover:shadow-sm"
              >
                <ChevronLeft size={18} />
              </button>
              <button
                type="button"
                aria-label="Next"
                disabled={relatedActive >= relatedDevs.length - 1}
                onClick={() => {
                  const el = relatedScrollRef.current;
                  const card = el?.querySelector('a') as HTMLElement | null;
                  const step = card ? card.getBoundingClientRect().width + 24 : (el?.clientWidth ?? 0) * 0.85;
                  el?.scrollBy({ left: step, behavior: 'smooth' });
                }}
                className="flex h-11 w-11 items-center justify-center rounded-full border border-border bg-background text-foreground shadow-sm transition-all hover:border-[#00101f] hover:bg-[#00101f] hover:text-white hover:shadow-md active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-background disabled:hover:text-foreground disabled:hover:border-border disabled:hover:shadow-sm"
              >
                <ChevronRight size={18} />
              </button>
            </div>
          </div>
          <div
            ref={relatedScrollRef}
            className="mt-6 -mx-4 sm:mx-0 flex gap-6 overflow-x-auto overscroll-x-contain snap-x snap-mandatory scroll-smooth no-scrollbar px-4 sm:px-0 lg:grid lg:grid-cols-3 xl:grid-cols-4 lg:overflow-visible lg:snap-none lg:px-0"
            style={{ touchAction: 'pan-x' }}
          >
            {relatedDevs.map((d) => {
              const s = relatedSoldStats.get(d.name);
              return (
                <Link
                  key={d.slug}
                  to={`/developments/${d.slug}`}
                  className="group snap-start shrink-0 basis-[85%] xs:basis-[70%] sm:basis-[calc(50%-0.75rem)] lg:basis-auto lg:shrink overflow-hidden bg-card border border-border rounded-none hover:shadow-lg hover:-translate-y-0.5 transition-all duration-300"
                >
                  <div className="relative">
                    <Thumbnail
                      src={d.cover || residential}
                      alt={d.location ? `New development in ${d.location}` : 'New development'}
                      wrapperClassName="aspect-[4/3] sm:aspect-[652/460]"
                      className="w-full h-full object-cover object-center transition-transform duration-700 group-hover:scale-105"
                    />
                    {/* Status badge — same top-left treatment as property listing
                        cards, but a development reports progress rather than a
                        single Sold/Reserved/For Sale state. */}
                    {s && s.total > 0 && (
                      <span className="absolute top-0 left-0 inline-flex items-center px-3 py-1.5 rounded-none bg-foreground text-background text-[11px] font-semibold uppercase tracking-wide">
                        Sold {s.pct}%
                      </span>
                    )}
                  </div>
                  <div className="p-5">
                    {d.minPrice != null && (
                      <p className="text-lg font-semibold text-foreground flex items-start gap-1.5">
                        {d.minPrice === d.maxPrice
                          ? formatEur(d.minPrice)
                          : `From ${priceRange(d)}`}
                        <ArrowUpRight
                          size={18}
                          className="shrink-0 mt-0.5 text-accent opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-300"
                        />
                      </p>
                    )}
                    <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground text-base">
                      {[bedRangeShort(d), bathRangeShort(d), developmentCategoryLabel(d.categories)].filter(Boolean).join(' | ')}
                    </p>
                    {d.location && (
                      <p className="text-foreground/60 mt-0.5 text-base">
                        {d.location}
                      </p>
                    )}
                    {s && s.total > 0 && (
                      <div className="mt-3">
                        <div className="flex items-center justify-between text-sm text-muted-foreground mb-1">
                          <span>{s.sold} of {s.total} sold</span>
                          <span>{s.pct}%</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                          <div className="h-full bg-accent rounded-full" style={{ width: `${s.pct}%` }} />
                        </div>
                      </div>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
          {relatedDevs.length > 1 && (
            <div className="mt-4 flex lg:hidden justify-center gap-1.5">
              {relatedDevs.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  aria-label={`Go to slide ${i + 1}`}
                  onClick={() => {
                    const el = relatedScrollRef.current;
                    const child = el?.firstElementChild?.children[i] as HTMLElement | undefined;
                    if (el && child) el.scrollTo({ left: child.offsetLeft - 16, behavior: 'smooth' });
                  }}
                  className={`h-1.5 rounded-full transition-all ${i === relatedActive ? 'w-6 bg-foreground' : 'w-1.5 bg-foreground/25'}`}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {dev && (
        <>
          <TourDialog
            open={openTour}
            onOpenChange={setOpenTour}
            property={{
              id: dev.slug,
              title: publicDevTitle,
              location: dev.location ?? '',
              image: dev.cover ?? residential,
              price: dev.minPrice != null ? `From ${formatEur(dev.minPrice)}` : 'Price on request',
              beds: dev.minBeds,
              baths: dev.minBaths,
              size: null,
              totalCoveredArea: totalCoveredAreaRange(dev.units),
            } as TourProperty}
          />
          <EnquiryDialog
            open={openEnquiry}
            onOpenChange={setOpenEnquiry}
            property={{
              title: publicDevTitle,
              cat: dev.categories[0] ?? 'Development',
              location: dev.location ?? '',
              price: dev.minPrice != null ? `From ${formatEur(dev.minPrice)}` : 'Price on request',
              status: 'Available',
              img: dev.cover ?? residential,
            } as EnquiryProperty}
          />
        </>
      )}

      {/* Floor plan viewer — simple full-screen slider, shared across every
          unit in the project. */}
      {floorPlanOpen && floorPlans.length > 0 && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Floor plans"
          className="fixed inset-0 z-[100] bg-[#00101f] flex flex-col"
        >
          <div className="flex items-center justify-between px-4 sm:px-6 h-14 shrink-0 text-white">
            <span className="font-montserrat font-extrabold uppercase tracking-[0.15em] text-sm">Memories</span>
            <span className="text-sm tracking-wide">
              {floorPlans[floorPlanIndex]?.label || `${floorPlanIndex + 1} / ${floorPlans.length}`}
            </span>
            <div className="flex items-center gap-4">
              {/\.pdf(\?|$)/i.test(floorPlans[floorPlanIndex]?.url ?? '') && !pdfLoading && !pdfError && (
                <button
                  type="button"
                  onClick={() => setPdfZoomed((z) => !z)}
                  aria-label={pdfZoomed ? 'Zoom out' : 'Zoom in'}
                  className="text-white/90 hover:text-white transition-colors"
                >
                  {pdfZoomed ? <span className="text-lg leading-none">−</span> : <ZoomIn size={20} />}
                </button>
              )}
              <button type="button" onClick={() => setFloorPlanOpen(false)} aria-label="Close" className="text-white/90 hover:text-white transition-colors">
                <X size={22} />
              </button>
            </div>
          </div>

          <div className="relative flex-1 overflow-auto px-4 pb-4 flex items-start justify-center">
            {(() => {
              const current = floorPlans[floorPlanIndex];
              const isPdf = /\.pdf(\?|$)/i.test(current?.url ?? '');
              if (isPdf) {
                return (
                  <div className="min-h-full w-full flex items-center justify-center py-4">
                    {pdfLoading && (
                      <div className="text-white/70 text-sm">Loading floor plan…</div>
                    )}
                    {pdfError && (
                      <div className="text-white/70 text-sm flex flex-col items-center gap-3">
                        <span>Couldn't load this floor plan.</span>
                        <a
                          href={current?.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline underline-offset-4"
                        >
                          Open PDF in a new tab
                        </a>
                      </div>
                    )}
                    <canvas
                      ref={pdfCanvasRef}
                      className={`bg-white transition-transform duration-200 ${pdfLoading || pdfError ? 'hidden' : ''}`}
                      style={{
                        maxWidth: pdfZoomed ? 'none' : '100%',
                        height: 'auto',
                        width: pdfZoomed ? '200%' : 'auto',
                        cursor: pdfZoomed ? 'zoom-out' : 'zoom-in',
                      }}
                      onClick={() => setPdfZoomed((z) => !z)}
                    />
                  </div>
                );
              }
              return (
                <img
                  src={current?.url}
                  alt={current?.label || `Floor plan ${floorPlanIndex + 1}`}
                  className="max-w-full max-h-full object-contain m-auto"
                />
              );
            })()}

            {floorPlans.length > 1 && (
              <>
                <button
                  type="button"
                  aria-label="Previous floor plan"
                  onClick={() => setFloorPlanIndex((i) => (i - 1 + floorPlans.length) % floorPlans.length)}
                  className="absolute left-2 top-1/2 -translate-y-1/2 text-white/90 hover:text-white transition-colors"
                >
                  <ChevronLeft size={32} />
                </button>
                <button
                  type="button"
                  aria-label="Next floor plan"
                  onClick={() => setFloorPlanIndex((i) => (i + 1) % floorPlans.length)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-white/90 hover:text-white transition-colors"
                >
                  <ChevronRight size={32} />
                </button>
              </>
            )}
          </div>
        </div>,
        document.body
      )}
    </>
  );
};

const FACT_CARD_SIZES = {
  sm: 'text-sm sm:text-lg',
  md: 'text-base sm:text-xl',
  lg: 'text-lg sm:text-2xl',
} as const;

const FactCard = ({
  icon,
  label,
  value,
  size = 'md',
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  size?: keyof typeof FACT_CARD_SIZES;
}) => (
  <div className="rounded-xl border border-border bg-card p-3 sm:p-4">
    <div className="text-muted-foreground">{icon}</div>
    <p className={`mt-2 font-semibold text-foreground leading-tight break-words ${FACT_CARD_SIZES[size]}`}>{value}</p>
    <p className="mt-1 text-xs text-muted-foreground">{label}</p>
  </div>
);

export default DevelopmentDetail;
