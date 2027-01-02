import { Decimal } from "decimal.js";

/** From this quantity upwards, each unit is charged at this rate instead of the normal one. */
export interface QuantityRate {
  minQuantity: number;
  rate: number;
}

/** Reads the rates saved on a client, lowest quantity first. */
export function readQuantityRates(value: unknown): QuantityRate[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((r): r is QuantityRate => Number.isInteger(r?.minQuantity) && typeof r?.rate === "number" && r.rate > 0)
    .map(({ minQuantity, rate }) => ({ minQuantity, rate }))
    .sort((a, b) => a.minQuantity - b.minQuantity);
}

/** What a client pays for an order of this quantity. */
export function orderCharge(baseRate: Decimal.Value, rates: QuantityRate[], quantity: number): Decimal {
  const special = rates.filter((r) => r.minQuantity <= quantity).sort((a, b) => b.minQuantity - a.minQuantity)[0];
  return new Decimal(special ? special.rate : baseRate).mul(quantity).toDecimalPlaces(2);
}
