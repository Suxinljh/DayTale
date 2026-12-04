import { Button as HeroButton } from "@heroui/react";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

/**
 * HeroUI Button, wrapped so call sites keep the API they already use
 * (`variant="inverse"`, `size="xl"`, `disabled`). Colour comes from the HeroUI
 * theme vars (--accent is the brand violet), layout from the size scale below.
 */
const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-full font-medium",
  {
    variants: {
      variant: {
        primary: "",
        secondary: "border border-line bg-paper-raised text-ink hover:border-ink/40",
        ghost: "text-muted hover:bg-transparent hover:text-ink",
        danger: "",
        /* Dark-surface variants used by the auth flow. */
        inverse:
          "bg-neutral-0 text-neutral-1000 hover:bg-neutral-200 disabled:border disabled:border-bone-a200 disabled:bg-neutral-0/[0.06] disabled:text-neutral-450",
      },
      size: {
        sm: "h-8 px-3 text-xs",
        md: "h-10 px-5 text-sm",
        lg: "h-12 px-6 text-base",
        xl: "h-[60px] px-7 text-[15px]",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  },
);

/** Our semantic variant -> the HeroUI variant that owns the colour. */
const HERO_VARIANT = {
  primary: "primary",
  secondary: "outline",
  ghost: "ghost",
  danger: "danger-soft",
  inverse: "ghost",
} as const;

export type ButtonProps = Omit<
  ComponentProps<typeof HeroButton>,
  "variant" | "size" | "isDisabled" | "className"
> &
  VariantProps<typeof buttonVariants> & {
    className?: string;
    /** Native disabled, mapped onto React Aria's isDisabled. */
    disabled?: boolean;
  };

export function Button({
  className,
  variant,
  size,
  disabled,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <HeroButton
      variant={HERO_VARIANT[variant ?? "primary"]}
      isDisabled={disabled}
      type={type}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
