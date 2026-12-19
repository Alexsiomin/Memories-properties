import { useState } from 'react';
import { Plus } from 'lucide-react';
import BuySellEnquiryDialog from '@/components/BuySellEnquiryDialog';

// Floating "+" launcher, fixed bottom-right (desktop only), that opens the
// Buy/Sell enquiry form. Replaces the previous OLIVIA AI concierge launcher
// in this same corner.
export default function EnquiryLauncher() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open enquiry form"
        className="fixed bottom-6 right-4 md:bottom-10 md:right-6 z-[100] h-14 w-14 rounded-full bg-menu text-menu-foreground shadow-[0_15px_40px_-10px_hsl(var(--menu)/0.5)] hidden md:flex items-center justify-center hover:scale-105 transition-transform"
      >
        <Plus size={24} />
      </button>
      <BuySellEnquiryDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
