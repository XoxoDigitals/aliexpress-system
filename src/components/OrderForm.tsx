"use client";
import { useState } from "react";
import { api, MAX_QUANTITY } from "@/lib/utils";
import { todayKey } from "@/lib/dates";
import { Button, ErrorNote, Field, Input, Modal, Select, Textarea } from "./ui";
import { useApp } from "./AppContext";
import type { OrderRow } from "./OrdersClient";

const EMPTY = { orderNumber: "", orderDate: "", clientReference: "", customerDetails: "", productUrl: "", variantName: "", quantity: "1", cardInfo: "" };
const ADDRESS_EXAMPLE = "Full name\nStreet address\nCity, State ZIP\nCountry\nPhone";

type EditableOrder = OrderRow & { customerDetails: string; productUrl: string; hasCard: boolean };

/** Creates an order, or edits the one passed in. */
export function OrderForm({ order, onClose, onSaved }: { order?: EditableOrder; onClose: () => void; onSaved: () => void }) {
  const { role, clients, team, activeClientId } = useApp();
  const [form, setForm] = useState(
    order
      ? {
          orderNumber: order.orderNumber,
          orderDate: order.orderDate,
          clientReference: order.clientReference ?? "",
          customerDetails: order.customerDetails,
          productUrl: order.productUrl,
          variantName: order.variantName,
          quantity: String(order.quantity),
          cardInfo: "",
        }
      : { ...EMPTY, orderDate: todayKey() }
  );
  const [clientId, setClientId] = useState(activeClientId);
  const [assignedToId, setAssignedToId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const isAdmin = role === "ADMIN";
  const set = (key: keyof typeof EMPTY, value: string) => setForm((f) => ({ ...f, [key]: value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api(order ? `/api/orders/${order.id}` : "/api/orders", {
        method: order ? "PATCH" : "POST",
        body: {
          orderNumber: form.orderNumber,
          orderDate: form.orderDate || undefined,
          customerDetails: form.customerDetails,
          productUrl: form.productUrl,
          variantName: form.variantName,
          quantity: form.quantity,
          cardInfo: form.cardInfo,
          ...(isAdmin ? { clientReference: form.clientReference } : {}),
          ...(isAdmin && !order ? { clientId, assignedToId: assignedToId || null } : {}),
        },
      });
      onSaved();
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  const referenceField = (
    <Field label="Client reference">
      <Input value={form.clientReference} maxLength={120} onChange={(e) => set("clientReference", e.target.value)} />
    </Field>
  );

  return (
    <Modal title={order ? "Edit order" : "New order"} onClose={onClose} wide>
      <form onSubmit={submit} className="space-y-4" autoComplete="off">
        {isAdmin && !order && (
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Client *">
              <Select value={clientId} onChange={(e) => setClientId(e.target.value)} required>
                <option value="">Select client…</option>
                {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </Field>
            <Field label="Assign to">
              <Select value={assignedToId} onChange={(e) => setAssignedToId(e.target.value)}>
                <option value="">Leave unassigned</option>
                {team.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </Select>
            </Field>
            {referenceField}
          </div>
        )}
        {isAdmin && order && referenceField}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={order ? "Order ID *" : "Order ID"} hint={order ? undefined : "Optional. Leave blank to generate one automatically."}>
            <Input required={!!order} value={form.orderNumber} maxLength={60} onChange={(e) => set("orderNumber", e.target.value)} placeholder="e.g. 3456789012" />
          </Field>
          <Field label="Order date" hint="The day you received the order. Today is filled in for you.">
            <Input type="date" max={todayKey()} value={form.orderDate} onChange={(e) => set("orderDate", e.target.value)} />
          </Field>
        </div>
        <Field label="Customer details *">
          <Textarea rows={5} required placeholder={ADDRESS_EXAMPLE} value={form.customerDetails} onChange={(e) => set("customerDetails", e.target.value)} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-[1fr_1fr_7rem]">
          <Field label="Product link *">
            <Input type="url" required placeholder="https://" value={form.productUrl} onChange={(e) => set("productUrl", e.target.value)} />
          </Field>
          <Field label="Variant name *">
            <Input required value={form.variantName} onChange={(e) => set("variantName", e.target.value)} />
          </Field>
          <Field label="Quantity *">
            <Input type="number" required min="1" max={MAX_QUANTITY} step="1" value={form.quantity} onChange={(e) => set("quantity", e.target.value)} />
          </Field>
        </div>
        <Field label="Card info" hint={order?.hasCard ? "Leave blank to keep the saved card info." : "Masked and encrypted after saving, then deleted once the order is processing."}>
          <Textarea
            rows={3}
            aria-label="Card info"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            data-1p-ignore
            data-lpignore="true"
            value={form.cardInfo}
            onChange={(e) => set("cardInfo", e.target.value)}
          />
        </Field>
        <ErrorNote message={error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={saving}>{saving ? "Saving…" : order ? "Save changes" : "Create order"}</Button>
        </div>
      </form>
    </Modal>
  );
}
