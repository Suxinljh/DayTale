import { useEffect, useState } from "react";

import { subscribeToToasts, type ToastMessage } from "@/components/ui/toast";

export function Toaster() {
  const [toast, setToast] = useState<ToastMessage | null>(null);

  useEffect(() => subscribeToToasts(setToast), []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  if (!toast) return null;

  return (
    <div
      key={toast.id}
      role="status"
      aria-live="polite"
      className="motion-fade-fast pointer-events-none fixed bottom-6 left-1/2 z-[70] -translate-x-1/2 rounded-full border border-line bg-paper-raised px-4 py-2.5 text-[13px] text-neutral-0 shadow-[0_24px_60px_-24px_rgba(0,0,0,0.96)]"
    >
      {toast.text}
    </div>
  );
}
