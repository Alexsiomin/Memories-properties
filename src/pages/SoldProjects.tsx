import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { fetchAllRows } from '@/lib/fetchAllRows';
import { getHiddenDeveloperIds } from '@/lib/propertyDisplay';
import SEO from '@/components/SEO';
import ListingGallery from '@/components/ListingGallery';
import {
  buildDevelopments,
  bedRange,
  bathRange,
  formatEur,
  priceRange,
  developmentGallery,
  type Development,
  type UnitRow,
} from '@/lib/developments';
import residential from '@/assets/proj-residential.jpg';

const SoldProjects = () => {
  const navigate = useNavigate();
  const [rows, setRows] = useState<UnitRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [sort, setSort] = useState<'price-asc' | 'price-desc'>('price-asc');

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
          .select('id, slug, title, location, category, price, price_value, beds, baths, status, listing_type, cover_image, images, project_name')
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

  const developments = useMemo(() => {
    const list = buildDevelopments(rows, { sold: true });
    const sorted = [...list].sort((a, b) => (a.minPrice ?? Infinity) - (b.minPrice ?? Infinity));
    return sort === 'price-asc' ? sorted : sorted.reverse();
  }, [rows, sort]);

  return (
    <>
      <SEO
        title="Sold Projects | Memories"
        description="Explore our portfolio of sold-out developments and completed projects — a track record of successful new-build communities."
      />
      <div className="container mx-auto px-4 sm:px-6 pt-10 pb-8 sm:pt-14 sm:pb-2">
        <h1 className="text-center font-semibold tracking-tight text-[hsl(212_100%_10%)] uppercase text-2xl sm:text-4xl mb-4">
          Sold Out Developments
        </h1>
        <p className="max-w-[60ch] mx-auto text-center text-muted-foreground text-base sm:text-lg leading-snug mb-8 sm:mb-10">
          A showcase of completed and fully sold projects — proof of demand for the developments we represent.
        </p>
      </div>

      <section className="container mx-auto px-4 sm:px-6 pt-10">
        {!loading && developments.length > 0 && (
          <div className="flex items-center justify-between border-b border-border pb-4 mb-8">
            <p className="text-sm text-muted-foreground">
              {developments.length} Results
            </p>
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as 'price-asc' | 'price-desc')}
              className="text-sm border border-border rounded-none px-3 py-1.5 bg-background text-foreground"
              aria-label="Sort projects"
            >
              <option value="price-asc">Price: Low to High</option>
              <option value="price-desc">Price: High to Low</option>
            </select>
          </div>
        )}
      </section>

      {/* Listings — fixed 1 column on mobile, 2 on desktop; edge-to-edge on
          mobile, padded from sm: up, matching the Projects page. */}
      <section className="mx-auto max-w-[1800px] px-0 sm:px-8 pb-10">
        {loading ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="rounded-none overflow-hidden border border-border">
                <div className="aspect-[4/3] bg-muted animate-pulse" />
                <div className="p-5 space-y-3">
                  <div className="h-4 w-2/3 bg-muted animate-pulse rounded" />
                  <div className="h-4 w-1/2 bg-muted animate-pulse rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : developments.length === 0 ? (
          <div className="text-center text-muted-foreground py-16">
            No sold projects to show yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {developments.map((d: Development, i) => (
              <article
                key={`${d.slug}-${i}`}
                className="group reveal cursor-pointer rounded-none overflow-hidden bg-card border border-border"
                data-reveal-delay={String((i % 2) * 100)}
                onClick={() => navigate(`/developments/${d.slug}`)}
              >
                {/* A plain div, not a <Link>/<a> — the gallery below renders its
                    own prev/next <button>s, and nesting a <button> inside an
                    <a> is invalid HTML that breaks click handling (clicking an
                    arrow would navigate instead of flipping the photo). */}
                <div>
                  <div className="relative">
                    <ListingGallery
                      images={(() => {
                        const gallery = developmentGallery(d);
                        return gallery.length ? gallery : [d.cover || residential];
                      })()}
                      alt={d.location ? `Sold-out development in ${d.location}` : 'Sold-out development'}
                    />
                    <span className="absolute top-0 left-0 inline-flex items-center px-3 py-1.5 rounded-none bg-foreground text-background text-[11px] font-semibold uppercase tracking-wide">
                      Sold Out
                    </span>
                  </div>
                  <div className="p-5">
                    <h3 className="text-lg font-montserrat font-extrabold text-foreground">
                      {d.name}
                    </h3>
                    {d.minPrice != null && (
                      <p className="mt-1 text-lg font-semibold text-foreground">
                        {d.minPrice === d.maxPrice
                          ? formatEur(d.minPrice)
                          : `From ${priceRange(d)}`}
                      </p>
                    )}
                    <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground text-base">
                      {[bedRange(d), bathRange(d), d.categories[0]].filter(Boolean).join(' | ')}
                    </p>
                    {d.location && (
                      <p className="text-foreground/60 mt-0.5 text-base">
                        {d.location}
                      </p>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </>
  );
};

export default SoldProjects;
