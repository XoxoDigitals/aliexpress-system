"use client";
import { useState } from "react";
import { api } from "@/lib/utils";
import { Button, Card, CardBody, ErrorNote, Field, Input } from "./ui";

const EMPTY = { currentPassword: "", newPassword: "", confirm: "" };

export function AccountClient() {
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [saving, setSaving] = useState(false);
  const set = (key: keyof typeof EMPTY, value: string) => {
    setDone(false);
    setForm((f) => ({ ...f, [key]: value }));
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setDone(false);
    if (form.newPassword !== form.confirm) return setError("The new passwords do not match");
    setSaving(true);
    setError(null);
    try {
      await api("/api/account/password", { body: { currentPassword: form.currentPassword, newPassword: form.newPassword } });
      setForm(EMPTY);
      setDone(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-md space-y-5">
      <h1 className="text-3xl font-semibold tracking-tight text-slate-900">Change password</h1>
      <Card>
        <CardBody>
          <form onSubmit={submit} className="space-y-4">
            <Field label="Current password *">
              <Input type="password" autoComplete="current-password" required value={form.currentPassword} onChange={(e) => set("currentPassword", e.target.value)} />
            </Field>
            <Field label="New password *" hint="At least 8 characters.">
              <Input type="password" autoComplete="new-password" required minLength={8} value={form.newPassword} onChange={(e) => set("newPassword", e.target.value)} />
            </Field>
            <Field label="Repeat new password *">
              <Input type="password" autoComplete="new-password" required minLength={8} value={form.confirm} onChange={(e) => set("confirm", e.target.value)} />
            </Field>
            <ErrorNote message={error} />
            {done && <p role="status" className="text-sm font-medium text-emerald-700">Password changed.</p>}
            <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Change password"}</Button>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
