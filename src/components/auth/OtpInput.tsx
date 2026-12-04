import { InputOTP, REGEXP_ONLY_DIGITS } from "@heroui/react";

import { cn } from "@/lib/utils";

const LENGTH = 6;

interface OtpInputProps {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  invalid?: boolean;
  autoFocus?: boolean;
}

/**
 * Six flat boxes (Sign PRD §6.3) backed by HeroUI's InputOTP, which brings
 * auto-advance, full-code paste and arrow-key walking from `input-otp`. The
 * default slot skin is replaced by the same flat sheet the text fields use.
 */
export function OtpInput({
  value,
  onChange,
  disabled,
  invalid,
  autoFocus,
}: OtpInputProps) {
  return (
    <InputOTP
      value={value}
      onChange={onChange}
      maxLength={LENGTH}
      pattern={REGEXP_ONLY_DIGITS}
      inputMode="numeric"
      autoComplete="one-time-code"
      autoFocus={autoFocus}
      isDisabled={disabled}
      isInvalid={invalid}
      aria-label="6 位验证码"
      className="w-full"
    >
      <InputOTP.Group className="grid w-full grid-cols-6 gap-1.5 sm:gap-2">
        {Array.from({ length: LENGTH }).map((_, index) => (
          <InputOTP.Slot
            key={index}
            index={index}
            className={cn(
              "h-[60px] w-full min-w-0 rounded-2xl border bg-neutral-800 text-center text-[19px] font-normal text-neutral-0 transition-colors",
              "data-[active=true]:border-neutral-200 data-[active=true]:ring-0 data-[active=true]:shadow-none",
              "data-[disabled=true]:opacity-50",
              invalid ? "border-neutral-450" : "border-bone-a200",
            )}
          />
        ))}
      </InputOTP.Group>
    </InputOTP>
  );
}
