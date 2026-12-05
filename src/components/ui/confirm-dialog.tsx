import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { Spinner } from "@heroui/react";

interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  body: ReactNode;
  confirmLabel: string;
  /** Shown on the confirm button while the request is in flight. */
  pendingLabel: string;
  isPending: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

/**
 * One confirmation surface for irreversible actions. Built on the native
 * `<dialog>` so the browser supplies the focus trap, Escape handling, inert page
 * and top-layer placement; the card on top is the same liquid-glass panel as
 * sign-out, so destructive prompts read as one family.
 */
export function ConfirmDialog({
  isOpen,
  title,
  body,
  confirmLabel,
  pendingLabel,
  isPending,
  onCancel,
  onConfirm,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) dialog.showModal();
    if (!isOpen && dialog.open) dialog.close();
  }, [isOpen]);

  const requestCancel = () => {
    if (isPending) return;
    onCancel();
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="confirm-dialog-title"
      aria-describedby="confirm-dialog-body"
      className="app-dialog m-auto w-[min(420px,calc(100vw-2rem))]"
      onCancel={(event) => {
        // Escape: let the state drive the close so the two stay in sync.
        event.preventDefault();
        requestCancel();
      }}
      onClose={() => {
        if (isOpen) onCancel();
      }}
      onClick={(event) => {
        // A click on ::backdrop is reported against the dialog element itself.
        if (event.target === dialogRef.current) requestCancel();
      }}
    >
      <div
        className="liquid-glass liquid-glass-panel p-6"
        style={{ "--lg-radius": "24px", gap: 0 } as CSSProperties}
      >
        <p
          id="confirm-dialog-title"
          className="text-[18px] leading-tight font-medium tracking-tight text-neutral-0"
        >
          {title}
        </p>
        <div
          id="confirm-dialog-body"
          className="mt-3 text-[13px] leading-relaxed text-neutral-100"
        >
          {body}
        </div>

        <div className="mt-6 flex gap-3">
          <button
            type="button"
            onClick={requestCancel}
            disabled={isPending}
            autoFocus
            className="h-11 flex-1 rounded-full bg-neutral-0/[0.07] text-[14px] text-neutral-0 transition-colors hover:bg-neutral-0/[0.13] disabled:opacity-45"
          >
            取消
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isPending}
            className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-neutral-0 text-[14px] text-neutral-1000 transition-colors hover:bg-neutral-100 disabled:opacity-45"
          >
            {isPending ? (
              <>
                <Spinner size="sm" color="current" aria-hidden />
                {pendingLabel}
              </>
            ) : (
              confirmLabel
            )}
          </button>
        </div>
      </div>
    </dialog>
  );
}
