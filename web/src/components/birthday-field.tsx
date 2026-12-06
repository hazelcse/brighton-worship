"use client";

import { useState } from "react";
import { MONTHS, daysIn } from "@/lib/birthday";

const input =
  "w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm font-normal outline-none focus:border-accent focus:ring-2 focus:ring-accent/20";

/**
 * A birthday as a Day and a Month select (no year), both or neither: the member form (a lead) and
 * Settings › Birthday (the person themselves). Sent as birthday_day and birthday_month, with
 * birthday_field=1 so the action knows the form has it.
 */
export function BirthdayField({ birthday, legend = true }: { birthday: string | null; legend?: boolean }) {
  const [month, setMonth] = useState(birthday ? String(Number(birthday.slice(0, 2))) : "");
  const [day, setDay] = useState(birthday ? String(Number(birthday.slice(3))) : "");
  const days = month ? daysIn(Number(month)) : 31;
  return (
    <fieldset className="space-y-2">
      <legend className={legend ? "text-sm font-medium" : "sr-only"}>
        Birthday <span className="font-normal text-muted">(optional)</span>
      </legend>
      <input type="hidden" name="birthday_field" value="1" />
      <div className="flex max-w-sm gap-2">
        <select
          name="birthday_day"
          aria-label="Birthday: day"
          value={day}
          onChange={(e) => setDay(e.target.value)}
          className={`${input} w-24`}
        >
          <option value="">Day</option>
          {Array.from({ length: days }, (_, i) => (
            <option key={i + 1} value={i + 1}>
              {i + 1}
            </option>
          ))}
        </select>
        <select
          name="birthday_month"
          aria-label="Birthday: month"
          value={month}
          onChange={(e) => {
            setMonth(e.target.value);
            // 31 April and the like: down to the month's last day.
            if (e.target.value && Number(day) > daysIn(Number(e.target.value))) setDay(String(daysIn(Number(e.target.value))));
          }}
          className={input}
        >
          <option value="">Month</option>
          {MONTHS.map((m, i) => (
            <option key={m} value={i + 1}>
              {m}
            </option>
          ))}
        </select>
      </div>
    </fieldset>
  );
}
