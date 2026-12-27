"use client";
import { useState } from "react";
import { Button, Field, Input } from "./ui";

/** Admin only: corrects the account name of one box. */
export function AccountNameForm({ accountName, busy, onSubmit, onCancel }: {
  accountName: string;
  busy: boolean;
  onSubmit: (accountName: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(accountName);
  const next = value.trim();
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); onSubmit(next); }}>
      <Field label="Account name">
        <Input maxLength={160} required autoFocus value={value} onChange={(e) => setValue(e.target.value)} />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={busy || !next || next === accountName}>Save</Button>
        <Button type="button" variant="secondary" size="sm" onClick={onCancel}>Close</Button>
      </div>
    </form>
  );
}
