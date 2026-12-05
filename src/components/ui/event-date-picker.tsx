import { Calendar } from "@heroui/react";
import { Calendar03FreeIcons } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useState } from "react";

import { formatEventDate } from "@/lib/format";
import { cn } from "@/lib/utils";

interface EventDatePickerProps {
  /** `YYYY-MM-DD`, the same shape the API stores. */
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
}

/**
 * HeroUI's Calendar behind a field-shaped trigger. The calendar is the picker;
 * the trigger just states the current date and opens it, so the form keeps one
 * row per field instead of carrying a permanent month grid.
 */
export function EventDatePicker({
  value,
  onChange,
  disabled,
  className,
}: EventDatePickerProps) {
  const [open, setOpen] = useState(false);

  return (
    <div className={cn(className)}>
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
        aria-haspopup="dialog"
        disabled={disabled}
        className="field-surface flex h-14 w-full items-center justify-between rounded-full px-5 text-[15px] text-neutral-0 outline-none disabled:opacity-50"
      >
        <span>{value ? formatEventDate(value) : "选择日期"}</span>
        <HugeiconsIcon
          icon={Calendar03FreeIcons}
          size={18}
          strokeWidth={1.6}
          aria-hidden
          className="text-neutral-450"
        />
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="选择发生日期"
          className="motion-pop mt-3 w-fit rounded-[24px] border border-line bg-paper-raised p-4"
        >
          <Calendar
            aria-label="发生日期"
            onChange={(next) => {
              if (!next) return;
              // CalendarDate.toString() is the ISO day, which is what we store.
              onChange(next.toString().slice(0, 10));
              setOpen(false);
            }}
          >
            <Calendar.Header>
              <Calendar.Heading />
              <Calendar.NavButton slot="previous" />
              <Calendar.NavButton slot="next" />
            </Calendar.Header>
            <Calendar.Grid>
              <Calendar.GridHeader>
                {(day) => <Calendar.HeaderCell>{day}</Calendar.HeaderCell>}
              </Calendar.GridHeader>
              <Calendar.GridBody>
                {(date) => <Calendar.Cell date={date} />}
              </Calendar.GridBody>
            </Calendar.Grid>
          </Calendar>
        </div>
      ) : null}
    </div>
  );
}
