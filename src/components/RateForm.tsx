"use client";
import { useState } from "react";
import { Button, Field, Input } from "./ui";

/** Admin only: changes what the client is charged for one order. */
export function RateForm({ rate, quantity, busy, onSubmit, onCancel }: {
  rate: number;
  quantity: number;
  busy: boolean;
  onSubmit: (rate: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(String(rate));
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); onSubmit(value); }}>
      <Field label={quantity > 1 ? `New total rate for ${quantity} units` : "New rate"} hint="Changes this order only.">
        <Input type="number" min="0.01" step="0.01" required autoFocus value={value} onChange={(e) => setValue(e.target.value)} />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={busy || Number(value) === rate}>Save rate</Button>
        <Button type="button" variant="secondary" size="sm" onClick={onCancel}>Close</Button>
      </div>
    </form>
  );
}
