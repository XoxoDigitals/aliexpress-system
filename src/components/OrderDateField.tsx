"use client";
import { useState } from "react";
import { fmtDay, todayKey } from "@/lib/dates";
import { Button, Input } from "./ui";

/** Shows the order date. Admins can correct it at any stage, because it decides the month the order counts in. */
export function OrderDateField({ value, editable, busy, onSave }: {
  value: string;
  editable: boolean;
  busy: boolean;
  onSave: (date: string) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <div>
      <dt className="text-xs font-medium text-slate-500">Order date</dt>
      {draft === null ? (
        <dd className="mt-0.5 flex items-center gap-2 text-sm text-slate-900">
          {fmtDay(value)}
          {editable && <Button type="button" variant="ghost" size="sm" onClick={() => setDraft(value)}>Change date</Button>}
        </dd>
      ) : (
        <dd className="mt-1">
          <form className="flex flex-wrap items-center gap-2" onSubmit={async (e) => { e.preventDefault(); if (await onSave(draft)) setDraft(null); }}>
            <Input aria-label="Order date" type="date" required max={todayKey()} value={draft} onChange={(e) => setDraft(e.target.value)} className="!w-40" />
            <Button type="submit" size="sm" disabled={busy || draft === value}>Save</Button>
            <Button type="button" variant="secondary" size="sm" onClick={() => setDraft(null)}>Close</Button>
          </form>
        </dd>
      )}
    </div>
  );
}
