import { useEffect, useRef, type CSSProperties } from "react";
import { Spinner } from "@heroui/react";

interface SignOutDialogProps {
  isOpen: boolean;
  isPending: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

/**
 * Signing out drops every cached query and sends the user back to the sign-in
 * screen, so it asks once first. Built on the native `<dialog>`: the browser
 * supplies the focus trap, Escape handling, inert page and top-layer placement,
 * and the card on top of it is the same liquid-glass surface as the header
 * pills. Destructive action sits on signal white, cancel on a faint fill.
 *
 * Shared by the settings page and the header account menu so both entry points
 * confirm with exactly the same surface and copy.
 */
export function SignOutDialog({
  isOpen,
  isPending,
  onCancel,
  onConfirm,
}: SignOutDialogProps) {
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
      aria-labelledby="sign-out-title"
      aria-describedby="sign-out-body"
      className="sign-out-dialog m-auto w-[min(420px,calc(100vw-2rem))]"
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
          id="sign-out-title"
          className="text-[18px] leading-tight font-medium tracking-tight text-neutral-0"
        >
          确认退出登录
        </p>
        <p
          id="sign-out-body"
          className="mt-3 text-[13px] leading-relaxed text-neutral-100"
        >
          退出后需要重新用邮箱验证码或密码登录。
        </p>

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
                退出中…
              </>
            ) : (
              "退出登录"
            )}
          </button>
        </div>
      </div>
    </dialog>
  );
}
