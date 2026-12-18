import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { useIsAdmin } from '@/hooks/use-is-admin';
import { useAuth } from '@/hooks/use-auth';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2, Pencil, Building2 } from 'lucide-react';
import { projectName } from '@/lib/developments';
import { fetchAllRows } from '@/lib/fetchAllRows';

type Row = {
  id: string;
  title: string;
  developer_id: string | null;
  region: string | null;
  created_at: string;
  status: string | null;
};

type Group = {
  title: string;
  developer_id: string | null;
  region: string | null;
  count: number;
  soldCount: number;
  created_at: string;
};

export default function AdminProjectEdit() {
  const { user, loading: authLoading } = useAuth();
  const { isAdmin, loading: adminLoading } = useIsAdmin();
  const [rows, setRows] = useState<Row[]>([]);
  const [developers, setDevelopers] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [soldFilter, setSoldFilter] = useState<'all' | 'sold' | 'available'>('all');
  const [developerFilter, setDeveloperFilter] = useState<string>('all');

  useEffect(() => {
    (async () => {
      // Paginated: a single request silently caps out at Supabase's
      // server-configured max row count (1000). Ordering newest-first meant
      // today's bulk feed syncs would push older legacy projects past that
      // cutoff and out of this editor entirely.
      const [props, { data: devs }] = await Promise.all([
        fetchAllRows<Row>((from, to) =>
          supabase
            .from('properties')
            .select('id, title, developer_id, region, created_at, status')
            .not('developer_id', 'is', null)
            .order('created_at', { ascending: false })
            .order('id', { ascending: true })
            .range(from, to)
        ).catch(() => []),
        supabase.from('developers').select('id, name'),
      ]);
      setRows(props);
      setDevelopers(Object.fromEntries((devs ?? []).map((d) => [d.id, d.name])));
      setLoading(false);
    })();
  }, []);

  const developerOptions = useMemo(() => {
    const ids = new Set(rows.map((r) => r.developer_id).filter((id): id is string => Boolean(id)));
    return Array.from(ids)
      .map((id) => ({ id, name: developers[id] || 'Unknown developer' }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [rows, developers]);

  const groups = useMemo(() => {
    const isSold = (s: string | null) => /sold|under offer/i.test(s || '');
    const map = new Map<string, Group>();
    for (const r of rows) {
      const name = projectName(r.title) || r.title;
      const key = `${name}||${r.developer_id ?? ''}`;
      const g = map.get(key);
      if (g) {
        g.count += 1;
        if (isSold(r.status)) g.soldCount += 1;
      } else {
        map.set(key, {
          title: name,
          developer_id: r.developer_id,
          region: r.region,
          count: 1,
          soldCount: isSold(r.status) ? 1 : 0,
          created_at: r.created_at,
        });
      }
    }
    let list = Array.from(map.values());
    if (soldFilter === 'sold') list = list.filter((g) => g.soldCount === g.count);
    else if (soldFilter === 'available') list = list.filter((g) => g.soldCount < g.count);
    if (developerFilter !== 'all') list = list.filter((g) => g.developer_id === developerFilter);
    if (q.trim()) {
      const s = q.toLowerCase();
      list = list.filter((g) => g.title.toLowerCase().includes(s));
    }
    return list.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }, [rows, q, soldFilter, developerFilter]);

  if (authLoading || adminLoading) return <div className="container mx-auto px-6 py-24">Loading…</div>;
  if (!user) return <Navigate to="/admin" replace />;
  if (!isAdmin) return <div className="container mx-auto px-6 py-24"><h1 className="text-4xl">Forbidden</h1></div>;

  return (
    <div className="container mx-auto px-6 py-8 max-w-4xl">
      <div className="flex items-center gap-3 mb-2">
        <Building2 className="h-6 w-6" />
        <h1 className="text-2xl font-semibold">Edit project (bulk)</h1>
      </div>
      <p className="text-sm text-muted-foreground mb-6">
        Pick a developer project to edit all its units together.
      </p>

      <div className="flex flex-wrap items-center gap-3 mb-4">
        <Input
          placeholder="Search projects…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="max-w-sm"
        />
        <Select value={developerFilter} onValueChange={setDeveloperFilter}>
          <SelectTrigger className="w-[220px]">
            <SelectValue placeholder="Developer" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All developers</SelectItem>
            {developerOptions.map((d) => (
              <SelectItem key={d.id} value={d.id}>
                {d.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          type="button"
          variant="outline"
          onClick={() => setSoldFilter((f) => (f === 'sold' ? 'all' : 'sold'))}
          aria-pressed={soldFilter === 'sold'}
          className={soldFilter === 'sold' ? 'border-foreground bg-foreground/5' : ''}
        >
          Sold out
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => setSoldFilter((f) => (f === 'available' ? 'all' : 'available'))}
          aria-pressed={soldFilter === 'available'}
          className={soldFilter === 'available' ? 'border-emerald-600 text-emerald-600 bg-emerald-50' : ''}
        >
          Available
        </Button>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-muted-foreground py-12">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading projects…
        </div>
      ) : groups.length === 0 ? (
        <p className="text-muted-foreground py-12">No developer projects found.</p>
      ) : (
        <div className="divide-y rounded-lg border">
          {groups.map((g) => (
            <div key={`${g.title}||${g.developer_id ?? ''}`} className="flex items-center justify-between gap-4 p-4">
              <div className="min-w-0">
                <p className="font-medium truncate">{g.title}</p>
                <p className="text-sm text-muted-foreground truncate">
                  {[g.developer_id ? developers[g.developer_id] : null, g.region, `${g.count} unit${g.count === 1 ? '' : 's'}`]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              <Button asChild variant="outline" size="sm">
                <Link
                  to={`/admin/projects/new?edit=${encodeURIComponent(g.title)}${g.developer_id ? `&dev=${encodeURIComponent(g.developer_id)}` : ''}`}
                >
                  <Pencil className="h-4 w-4 mr-1" /> Edit
                </Link>
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
