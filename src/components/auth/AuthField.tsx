import { Input, Label, TextField } from "@heroui/react";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import type { ComponentProps, ReactNode } from "react";

import { cn } from "@/lib/utils";

interface AuthFieldProps extends Omit<
  ComponentProps<typeof TextField>,
  "className" | "children"
> {
  label: string;
  icon: IconSvgElement;
  /** Optional control pinned to the right edge, e.g. a visibility toggle. */
  trailing?: ReactNode;
  /** Input-only attributes; TextField's own type surface omits them. */
  placeholder?: string;
  autoCapitalize?: string;
  className?: string;
}

/**
 * HeroUI-backed form field: label above, leading glyph, one flat pill surface.
 * Built on HeroUI's TextField + Input so label, validation and autofill wiring
 * come from the component instead of hand-rolled markup. `Input`'s own skin
 * (field fill, border, focus ring) is neutralised in `className`, and the pill
 * is one flat opaque sheet — no frosted layer, blur or sheen.
 */
export function AuthField({
  label,
  icon,
  trailing,
  placeholder,
  autoCapitalize,
  className,
  ...props
}: AuthFieldProps) {
  return (
    <TextField
      className={cn(
        // Autofill covers the field with `--color-field`; pointing it at the same
        // solid the pill uses keeps that cover invisible instead of a dark box.
        "space-y-2.5 [--color-field:var(--color-neutral-800)]",
        className,
      )}
      {...props}
    >
      <Label className="block text-[13px] font-medium text-neutral-200">{label}</Label>

      <div className="flex h-[60px] items-center gap-3 rounded-full border border-bone-a200 bg-neutral-800 pr-2 pl-5 transition-colors focus-within:border-neutral-200">
        <HugeiconsIcon
          icon={icon}
          size={18}
          strokeWidth={1.6}
          aria-hidden="true"
          className="shrink-0 text-neutral-450"
        />
        <Input
          placeholder={placeholder}
          autoCapitalize={autoCapitalize}
          className="h-full min-w-0 flex-1 rounded-none border-0 bg-transparent px-0 py-0 text-base text-neutral-0 caret-neutral-0 shadow-none outline-none placeholder:text-neutral-450 focus:bg-transparent focus:shadow-none focus:ring-0"
        />
        {trailing ? <div className="flex shrink-0 items-center">{trailing}</div> : null}
      </div>
    </TextField>
  );
}
