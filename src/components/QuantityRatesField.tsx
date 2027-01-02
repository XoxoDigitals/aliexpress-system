"use client";
import { Button, Input } from "./ui";
import { fmtMoney, MAX_QUANTITY } from "@/lib/utils";

export interface RateDraft { minQuantity: string; rate: string }

/** Optional client rates for larger quantities, with the resulting order total beside each one. */
export function QuantityRatesField({ rates, onChange }: { rates: RateDraft[]; onChange: (rates: RateDraft[]) => void }) {
  const set = (index: number, patch: Partial<RateDraft>) => onChange(rates.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  const last = Number(rates[rates.length - 1]?.minQuantity) || 1;
  return (
    <fieldset className="space-y-3 rounded-2xl border border-slate-900/10 bg-white/50 p-4">
      <legend className="sr-only">Different rate for larger quantities</legend>
      <div>
        <p className="text-xs font-semibold text-slate-700">Different rate for larger quantities</p>
        <p className="mt-0.5 text-xs text-slate-600">Optional. Without one, the normal rate is multiplied by the quantity.</p>
      </div>
      {rates.map((r, i) => (
        <div key={i}>
          <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
            <label className="text-xs text-slate-600">
              From quantity
              <Input className="mt-1" type="number" min="2" max={MAX_QUANTITY} step="1" required value={r.minQuantity} onChange={(e) => set(i, { minQuantity: e.target.value })} />
            </label>
            <label className="text-xs text-slate-600">
              Rate per unit (Rs)
              <Input className="mt-1" type="number" min="0.01" step="0.01" required value={r.rate} onChange={(e) => set(i, { rate: e.target.value })} />
            </label>
            <Button type="button" variant="ghost" size="sm" className="mb-1" aria-label={`Remove rate ${i + 1}`} onClick={() => onChange(rates.filter((_, x) => x !== i))}>Remove</Button>
          </div>
          {Number(r.minQuantity) > 1 && Number(r.rate) > 0 && (
            <p className="mt-1 text-xs text-slate-600">An order of {r.minQuantity} will cost {fmtMoney(Math.round(Number(r.minQuantity) * Number(r.rate) * 100) / 100)}.</p>
          )}
        </div>
      ))}
      {rates.length < 10 && (
        <Button type="button" variant="secondary" size="sm" onClick={() => onChange([...rates, { minQuantity: String(Math.min(MAX_QUANTITY, last + 1)), rate: "" }])}>Add quantity rate</Button>
      )}
    </fieldset>
  );
}
