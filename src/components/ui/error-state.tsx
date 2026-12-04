import { Button } from "@/components/ui/button";

interface ErrorStateProps {
  title?: string;
  message?: string;
  onRetry?: () => void;
}

export function ErrorState({
  title = "出了点问题。",
  message = "这个页面没能加载出来，请再试一次。",
  onRetry,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className="flex flex-col items-start gap-3 rounded-[24px] border border-line bg-neutral-0/[0.03] px-8 py-12"
    >
      <h2 className="text-2xl">{title}</h2>
      <p className="max-w-md text-sm text-muted">{message}</p>
      {onRetry ? (
        <Button variant="secondary" size="sm" onClick={onRetry} className="mt-2">
          重试
        </Button>
      ) : null}
    </div>
  );
}
