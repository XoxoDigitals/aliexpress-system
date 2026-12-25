"use client";
import { useState } from "react";
import { Button, Field, Input, Select } from "./ui";
import type { OrderBox } from "./OrdersClient";

const ROW = "grid items-end gap-4 sm:grid-cols-[1fr_1fr_auto]";
const CARRIERS = ["USPS", "UPS", "FedEx", "DHL", "Other"];

function BoxTitle({ index, total, note }: { index: number; total: number; note?: string }) {
  if (total < 2) return null;
  return (
    <p className="mb-2 text-xs font-semibold text-slate-700">
      Box {index + 1}
      {note && <span className="font-normal text-slate-500"> · {note}</span>}
    </p>
  );
}

/** Starts with one box per unit. Boxes can be removed when one account buys several units. */
export function ProcessForm({ quantity, busy, onSubmit }: {
  quantity: number;
  busy: boolean;
  onSubmit: (boxes: { accountName: string; price: string }[]) => void;
}) {
  const [boxes, setBoxes] = useState(() => Array.from({ length: quantity }, (_, key) => ({ key, accountName: "", price: "" })));
  const set = (key: number, patch: { accountName?: string; price?: string }) =>
    setBoxes((all) => all.map((b) => (b.key === key ? { ...b, ...patch } : b)));

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => { e.preventDefault(); onSubmit(boxes.map(({ accountName, price }) => ({ accountName, price }))); }}
    >
      {quantity > 1 && (
        <p className="text-sm text-slate-600">Quantity is {quantity}. Remove a box if one account bought more than one unit.</p>
      )}
      {boxes.map((b, i) => (
        <div key={b.key}>
          <BoxTitle index={i} total={quantity} />
          <div className={ROW}>
            <Field label="Account name *"><Input value={b.accountName} maxLength={160} onChange={(e) => set(b.key, { accountName: e.target.value })} required /></Field>
            <Field label="Price *"><Input type="number" min="0" step="0.01" value={b.price} onChange={(e) => set(b.key, { price: e.target.value })} required /></Field>
            {boxes.length > 1 && (
              <Button type="button" variant="ghost" aria-label={`Remove box ${i + 1}`} onClick={() => setBoxes(boxes.filter((x) => x.key !== b.key))}>Remove</Button>
            )}
          </div>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        {boxes.length < quantity && (
          <Button type="button" variant="secondary" onClick={() => setBoxes([...boxes, { key: Math.max(...boxes.map((b) => b.key)) + 1, accountName: "", price: "" }])}>
            Add box
          </Button>
        )}
        <Button type="submit" disabled={busy}>Set Processing</Button>
      </div>
    </form>
  );
}

export function TrackingForm({ boxes, busy, onSubmit }: {
  boxes: OrderBox[];
  busy: boolean;
  onSubmit: (boxes: { id: string; trackingNumber: string; carrier: string }[]) => void;
}) {
  const [draft, setDraft] = useState<Record<string, { trackingNumber?: string; carrier?: string }>>({});
  const set = (id: string, patch: { trackingNumber?: string; carrier?: string }) =>
    setDraft((d) => ({ ...d, [id]: { ...d[id], ...patch } }));
  const rows = boxes.map((b) => ({
    box: b,
    trackingNumber: draft[b.id]?.trackingNumber ?? b.trackingNumber ?? "",
    carrier: draft[b.id]?.carrier ?? b.carrier ?? "",
  }));
  const changed = rows.filter(
    (r) => r.trackingNumber.trim() && (r.trackingNumber.trim() !== r.box.trackingNumber || r.carrier !== (r.box.carrier ?? ""))
  );
  const completes = rows.every((r) => r.trackingNumber.trim());

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(changed.map((r) => ({ id: r.box.id, trackingNumber: r.trackingNumber, carrier: r.carrier })));
      }}
    >
      {rows.map((r, i) => (
        <div key={r.box.id}>
          <BoxTitle index={i} total={rows.length} note={r.box.accountName} />
          <div className="grid items-end gap-4 sm:grid-cols-2">
            <Field label="Tracking number *">
              <Input value={r.trackingNumber} maxLength={120} required={rows.length === 1} onChange={(e) => set(r.box.id, { trackingNumber: e.target.value })} />
            </Field>
            <Field label="Carrier">
              <Select value={r.carrier} onChange={(e) => set(r.box.id, { carrier: e.target.value })}>
                <option value="">Not specified</option>
                {CARRIERS.map((c) => <option key={c}>{c}</option>)}
              </Select>
            </Field>
          </div>
        </div>
      ))}
      <Button type="submit" disabled={busy || changed.length === 0}>{completes ? "Save and complete" : "Save tracking"}</Button>
      {rows.length > 1 && <p className="text-xs text-slate-500">The order completes when every box has a tracking number.</p>}
    </form>
  );
}

/** Admins see the saved prices. Team members do not, so their fields start blank. */
export function PriceForm({ boxes, busy, onSubmit, onCancel }: {
  boxes: OrderBox[];
  busy: boolean;
  onSubmit: (boxes: { id: string; price: string }[]) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<Record<string, string>>({});
  const saved = (b: OrderBox) => (b.price === undefined ? "" : String(b.price));
  const changed = boxes.filter((b) => draft[b.id] && draft[b.id] !== saved(b));

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => { e.preventDefault(); onSubmit(changed.map((b) => ({ id: b.id, price: draft[b.id] }))); }}
    >
      {boxes.map((b, i) => (
        <div key={b.id} className="max-w-sm">
          <BoxTitle index={i} total={boxes.length} note={b.accountName} />
          <Field label="New price">
            <Input type="number" min="0" step="0.01" value={draft[b.id] ?? saved(b)} onChange={(e) => setDraft((d) => ({ ...d, [b.id]: e.target.value }))} />
          </Field>
        </div>
      ))}
      <div className="flex gap-2">
        <Button type="submit" disabled={busy || changed.length === 0}>Save price</Button>
        <Button type="button" variant="secondary" onClick={onCancel}>Close</Button>
      </div>
    </form>
  );
}
