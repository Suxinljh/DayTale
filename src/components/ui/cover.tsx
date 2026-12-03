import { ImageIcon } from "lucide-react";

import { cn } from "@/lib/utils";

const GRADIENTS = [
  "from-[#d9c9b6] via-[#c4ad95] to-[#8f7a63]",
  "from-[#cfd3c9] via-[#aeb7a8] to-[#77816f]",
  "from-[#d8c3b9] via-[#c19c8c] to-[#8b6152]",
  "from-[#cdd1d8] via-[#a8afba] to-[#717886]",
];

function gradientFor(seed: string) {
  const index = [...seed].reduce((acc, char) => acc + char.charCodeAt(0), 0) % GRADIENTS.length;
  return GRADIENTS[index]!;
}

interface CoverProps {
  src?: string | null;
  alt: string;
  seed: string;
  className?: string;
  /** Tailwind aspect ratio utility, e.g. `aspect-[4/3]`. */
  ratioClassName?: string;
}

/** Photo first: a real cover when one exists, otherwise a quiet editorial tint. */
export function Cover({ src, alt, seed, className, ratioClassName }: CoverProps) {
  return (
    <div
      className={cn(
        "relative overflow-hidden bg-line/40",
        ratioClassName ?? "aspect-[4/3]",
        className,
      )}
    >
      {src ? (
        <img
          src={src}
          alt={alt}
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-700 hover:scale-[1.02]"
        />
      ) : (
        <div
          className={cn(
            "flex h-full w-full items-center justify-center bg-gradient-to-br text-paper/70",
            gradientFor(seed),
          )}
        >
          <ImageIcon aria-hidden className="size-8" strokeWidth={1.25} />
        </div>
      )}
    </div>
  );
}
