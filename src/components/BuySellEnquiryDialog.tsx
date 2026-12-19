import { useState, useEffect } from 'react';
import { ArrowRight } from 'lucide-react';
import { getVisitorJourneySnapshot } from '@/lib/visitor-journey';
import { getSessionId } from '@/lib/session-id';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import { trackLead } from '@/lib/track-lead';
import { PriceSelect } from '@/components/PriceSelect';

// Compact logo mark, mirrored from EnquiryDialog/Masthead's monogram — drawn
// inline so it inherits color via currentColor without an external asset.
const MonogramM = ({ className = '' }: { className?: string }) => (
  <svg viewBox="0 0 726.010389 470.801074" className={className} fill="currentColor" aria-hidden="true">
    <g transform="translate(-263.994806,887.794883) scale(0.1,-0.1)">
      <path d="M4919 8873 c-4 -36 -5 -113 -7 -495 l-2 -437 -437 4 c-241 2 -448 2
-460 -2 l-23 -5 0 -259 0 -259 -255 0 -255 0 0 259 0 258 -62 5 c-35 2 -223 4
-418 3 l-355 0 -3 -1888 -2 -1887 1595 0 1595 0 2 733 3 732 452 3 453 2 2
-732 3 -733 1578 -3 1577 -2 -2 1886 -3 1885 -395 0 -395 -1 -3 -260 -2 -260
-255 0 -255 0 -2 260 -3 261 -395 0 c-217 0 -423 3 -457 6 l-63 5 -2 462 -3
461 -1372 3 c-755 1 -1373 -1 -1374 -5z" />
    </g>
  </svg>
);

const lineInput =
  'rounded-none border-0 border-b border-foreground/25 bg-transparent px-0 h-8 py-0 shadow-none focus-visible:ring-0 focus-visible:border-foreground';
const lineLabel = 'text-sm font-normal text-foreground/70';

// Same property-type and region options as the quick enquiry form
// (EnquiryList.tsx), kept in sync by hand since both are short, stable lists.
const PROPERTY_TYPES = [
  'Apartment',
  'Villa',
  'Penthouse',
  'Land / Plot',
  'Commercial',
  'Investment project',
];

const REGIONS = ['Limassol', 'Paphos'];

const BUDGET_STEPS = [
  { value: 'under-250k', label: 'Under €250k' },
  { value: '250k-500k', label: '€250k – €500k' },
  { value: '500k-1m', label: '€500k – €1M' },
  { value: '1m-2m', label: '€1M – €2M' },
  { value: '2m-5m', label: '€2M – €5M' },
  { value: '5m-plus', label: '€5M+' },
];

const TIMELINE_STEPS = [
  { value: 'now', label: 'Now' },
  { value: '3-6-months', label: '3–6 Months' },
  { value: '6-plus-months', label: '6+ Months' },
];

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}

const BuySellEnquiryDialog = ({ open, onOpenChange }: Props) => {
  const { toast } = useToast();
  const { user } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const [intent, setIntent] = useState<'buy' | 'sell'>('buy');
  const empty = {
    fullName: '',
    email: '',
    phone: '',
    propertyType: '',
    region: '',
    budget: '',
    timeline: '',
    message: '',
  };
  const [form, setForm] = useState(empty);

  useEffect(() => {
    if (!open || !user) return;

    const loadProfile = async () => {
      const { data: profile } = await supabase
        .from('profiles')
        .select('first_name, last_name, phone_country, phone_number')
        .eq('id', user.id)
        .maybeSingle();

      const meta = (user.user_metadata ?? {}) as Record<string, string | undefined>;
      const metaFull = meta.full_name || meta.name || meta.display_name || '';
      const metaGiven = meta.given_name || metaFull.split(' ')[0] || '';
      const metaFamily = meta.family_name || metaFull.split(' ').slice(1).join(' ') || '';

      const firstName = profile?.first_name || metaGiven;
      const lastName = profile?.last_name || metaFamily;
      const fullName = [firstName, lastName].filter(Boolean).join(' ') || metaFull;
      const email = user.email || '';
      const phone = profile?.phone_number
        ? `${profile.phone_country || ''}${profile.phone_number}`.replace(/^\+\+/, '+')
        : '';

      setForm((f) => ({
        ...f,
        fullName: f.fullName || fullName,
        email: f.email || email,
        phone: f.phone || phone,
      }));
    };

    loadProfile();
  }, [open, user]);

  const resetAndClose = () => {
    onOpenChange(false);
    setTimeout(() => {
      setForm(empty);
      setIntent('buy');
    }, 200);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const budgetLabel = BUDGET_STEPS.find((b) => b.value === form.budget)?.label || null;
    const timelineLabel = TIMELINE_STEPS.find((t) => t.value === form.timeline)?.label || null;
    const { error } = await supabase.from('enquiries').insert({
      user_id: user?.id ?? null,
      first_name: form.fullName.trim(),
      email: form.email.trim() || null,
      phone: form.phone || null,
      property_type: form.propertyType || null,
      region: form.region || null,
      message: form.message.trim() || null,
      session_id: getSessionId(),
      metadata: {
        intent,
        budget: budgetLabel,
        timeline: timelineLabel,
        source: intent === 'buy' ? 'Buy enquiry' : 'Sell enquiry',
        source_path: typeof window !== 'undefined' ? window.location.pathname : null,
        journey: getVisitorJourneySnapshot(),
      },
    });
    setSubmitting(false);
    if (error) {
      toast({
        title: 'Something went wrong',
        description: 'Please try again in a moment.',
        variant: 'destructive',
      });
      return;
    }
    trackLead(intent === 'buy' ? 'buy_enquiry' : 'sell_enquiry', {
      property_type: form.propertyType || null,
      region: form.region || null,
    });
    resetAndClose();
    toast({
      title: 'Enquiry received',
      description: 'A partner will reach out within 24 hours.',
    });
  };

  return (
    <Dialog open={open} onOpenChange={(v) => (v ? onOpenChange(v) : resetAndClose())}>
      <DialogContent className="left-0 top-0 h-full w-full max-w-none translate-x-0 translate-y-0 rounded-none overflow-y-auto sm:left-1/2 sm:top-1/2 sm:h-auto sm:w-full sm:max-w-lg sm:min-h-[600px] sm:max-h-[90vh] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-lg bg-background border border-foreground/15">
        <DialogHeader className="pt-4">
          <div className="flex justify-center mb-2">
            <MonogramM className="h-8 w-8 text-foreground" />
          </div>
          <DialogTitle className="text-3xl md:text-4xl font-bold leading-tight text-center tracking-tight whitespace-pre-line">
            ENQUIRE WITH{'\n'}MEMORIES
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-5 mt-2">
          <div className="grid grid-cols-2">
            {(['buy', 'sell'] as const).map((i) => (
              <button
                key={i}
                type="button"
                onClick={() => setIntent(i)}
                className={`h-11 uppercase tracking-[0.2em] font-semibold text-sm transition-colors ${
                  intent === i
                    ? 'bg-foreground text-background'
                    : 'bg-transparent border border-foreground/20 text-foreground/60 hover:text-foreground'
                }`}
              >
                {i === 'buy' ? 'Buy' : 'Sell'}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <PriceSelect
              value={form.propertyType}
              onChange={(v) => setForm({ ...form, propertyType: v })}
              placeholder="Property type"
              options={PROPERTY_TYPES.map((t) => ({ value: t, label: t }))}
            />
            <PriceSelect
              value={form.region}
              onChange={(v) => setForm({ ...form, region: v })}
              placeholder={intent === 'buy' ? 'Preferred region' : 'Property region'}
              options={REGIONS.map((r) => ({ value: r, label: r }))}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <PriceSelect
              value={form.budget}
              onChange={(v) => setForm({ ...form, budget: v })}
              placeholder={intent === 'buy' ? 'Budget' : 'Estimated value'}
              options={BUDGET_STEPS}
            />
            <PriceSelect
              value={form.timeline}
              onChange={(v) => setForm({ ...form, timeline: v })}
              placeholder={intent === 'buy' ? 'Looking to buy' : 'Looking to sell'}
              options={TIMELINE_STEPS}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-5 pt-2">
            <div className="space-y-1">
              <Label htmlFor="bs-fullName" className={lineLabel}>Full Name*</Label>
              <Input
                id="bs-fullName"
                required
                className={lineInput}
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="bs-email" className={lineLabel}>Email*</Label>
              <Input
                id="bs-email"
                type="email"
                required
                className={lineInput}
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="bs-phone" className={lineLabel}>Phone*</Label>
              <Input
                id="bs-phone"
                type="tel"
                required
                className={lineInput}
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, '').slice(0, 15) })}
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label htmlFor="bs-message" className={lineLabel}>Message (Optional)</Label>
            <Textarea
              id="bs-message"
              rows={4}
              className={lineInput}
              value={form.message}
              onChange={(e) => setForm({ ...form, message: e.target.value })}
            />
          </div>

          <div className="pt-1">
            <Button
              type="submit"
              disabled={submitting}
              className="rounded-none bg-foreground text-background hover:bg-foreground/90 px-5 py-2 text-sm gap-2 group"
            >
              <span className="story-link-group">
                {submitting ? 'Sending…' : 'Send Enquiry'}
              </span>
              <ArrowRight size={14} />
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default BuySellEnquiryDialog;
