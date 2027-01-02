"use client";
import { useState } from "react";
import { Button, Field, Input, Select } from "./ui";
import type { OrderBox } from "./OrdersClient";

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

/** Shows one box per unit. Only one has to be filled in, the rest can be added after processing starts. */
export function ProcessForm({ quantity, hasCard, busy, onSubmit }: {
  quantity: number;
  hasCard: boolean;
  busy: boolean;
  onSubmit: (boxes: { accountName: string; price: string }[]) => void;
}) {
  const [boxes, setBoxes] = useState(() => Array.from({ length: quantity }, () => ({ accountName: "", price: "" })));
  const set = (index: number, patch: { accountName?: string; price?: string }) =>
    setBoxes((all) => all.map((b, i) => (i === index ? { ...b, ...patch } : b)));
  const started = (b: { accountName: string; price: string }) => Boolean(b.accountName.trim() || b.price);
  const filled = boxes.filter(started);

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onSubmit(filled); }}>
      {quantity > 1 && (
        <p className="text-sm text-slate-600">
          Quantity is {quantity}. Fill in the boxes you have now and leave the rest blank. You can add them later.
          {hasCard && " Card info is deleted when you set Processing, so copy it first if you still need it."}
        </p>
      )}
      {boxes.map((b, i) => {
        const required = started(b) || (filled.length === 0 && i === 0);
        return (
          <div key={i}>
            <BoxTitle index={i} total={quantity} />
            <BoxFields {...b} required={required} onChange={(patch) => set(i, patch)} />
          </div>
        );
      })}
      <Button type="submit" disabled={busy}>Set Processing</Button>
    </form>
  );
}

function BoxFields({ accountName, price, required, onChange }: {
  accountName: string;
  price: string;
  required: boolean;
  onChange: (patch: { accountName?: string; price?: string }) => void;
}) {
  const mark = required ? " *" : "";
  return (
    <div className="grid items-end gap-4 sm:grid-cols-2">
      <Field label={`Account name${mark}`}><Input value={accountName} maxLength={160} onChange={(e) => onChange({ accountName: e.target.value })} required={required} /></Field>
      <Field label={`Price in USD${mark}`}><Input type="number" min="0" step="0.01" value={price} onChange={(e) => onChange({ price: e.target.value })} required={required} /></Field>
    </div>
  );
}

/** Adds one more box to an order that is already processing. */
export function AddBoxForm({ busy, onSubmit }: {
  busy: boolean;
  onSubmit: (box: { accountName: string; price: string }) => void;
}) {
  const [box, setBox] = useState({ accountName: "", price: "" });
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onSubmit(box); }}>
      <BoxFields {...box} required onChange={(patch) => setBox((b) => ({ ...b, ...patch }))} />
      <Button type="submit" disabled={busy}>Add box</Button>
    </form>
  );
}

export function TrackingForm({ boxes, quantity, busy, onSubmit }: {
  boxes: OrderBox[];
  quantity: number;
  busy: boolean;
  onSubmit: (boxes: { id: string; trackingNumber: string; carrier: string }[], complete: boolean) => void;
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
  const allTracked = rows.every((r) => r.trackingNumber.trim());
  const missing = quantity - boxes.length;
  const submit = (complete: boolean) =>
    onSubmit(changed.map((r) => ({ id: r.box.id, trackingNumber: r.trackingNumber, carrier: r.carrier })), complete);

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => { e.preventDefault(); submit(false); }}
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
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy || changed.length === 0}>{allTracked && missing <= 0 ? "Save and complete" : "Save tracking"}</Button>
        {allTracked && missing > 0 && (
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={() => { if (window.confirm("Complete this order without adding more boxes?")) submit(true); }}
          >
            Complete without more boxes
          </Button>
        )}
      </div>
      {missing > 0 ? (
        <p className="text-xs text-slate-500">{boxes.length} of {quantity} boxes added. The order stays in Processing until you add the rest or complete it without them.</p>
      ) : (
        rows.length > 1 && <p className="text-xs text-slate-500">The order completes when every box has a tracking number.</p>
      )}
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
          <Field label="New price in USD">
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

/** Corrects the saved tracking number of one box. */
export function EditTrackingForm({ box, busy, onSubmit, onCancel }: {
  box: OrderBox;
  busy: boolean;
  onSubmit: (tracking: { trackingNumber: string; carrier: string }) => void;
  onCancel: () => void;
}) {
  const [trackingNumber, setTrackingNumber] = useState(box.trackingNumber ?? "");
  const [carrier, setCarrier] = useState(box.carrier ?? "");
  const next = trackingNumber.trim();
  const same = next === box.trackingNumber && carrier === (box.carrier ?? "");
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); onSubmit({ trackingNumber: next, carrier }); }}>
      <Field label="Tracking number">
        <Input minLength={3} maxLength={120} required autoFocus value={trackingNumber} onChange={(e) => setTrackingNumber(e.target.value)} />
      </Field>
      <Field label="Carrier">
        <Select value={carrier} onChange={(e) => setCarrier(e.target.value)}>
          <option value="">Not specified</option>
          {[...new Set([...CARRIERS, ...(box.carrier ? [box.carrier] : [])])].map((c) => <option key={c}>{c}</option>)}
        </Select>
      </Field>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={busy || !next || same}>Save</Button>
        <Button type="button" variant="secondary" size="sm" onClick={onCancel}>Close</Button>
      </div>
    </form>
  );
}
