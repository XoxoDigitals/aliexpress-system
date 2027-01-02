import { Decimal } from "decimal.js";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { ok, handle } from "@/lib/api";
import { httpError, requireUser } from "@/lib/session";
import { orderScope, toNumber } from "@/lib/orders";
import { productKey } from "@/lib/products";
import { addDays, dayDate, dayKey, daySpan, isDayKey, monthRange, todayKey } from "@/lib/dates";

export const dynamic = "force-dynamic";

const MAX_RANGE_DAYS = 1100;
const DAILY_SERIES_DAYS = 92; // Longer periods are charted by month.

const sum = (values: (Prisma.Decimal | null)[]) =>
  values.reduce((s: Decimal, v) => (v ? s.plus(v.toString()) : s), new Decimal(0)).toDecimalPlaces(2).toNumber();

/** Reads ?month=2026-12, ?from=…&to=…, or ?days=30. */
function readPeriod(p: URLSearchParams): { from: string; to: string } {
  const month = p.get("month");
  if (month) {
    const range = monthRange(month);
    if (!range) throw httpError(400, "Invalid month");
    return range;
  }
  const from = p.get("from");
  const to = p.get("to");
  if (from || to) {
    if (!from || !to || !isDayKey(from) || !isDayKey(to)) throw httpError(400, "Choose a valid start and end date");
    if (from > to) throw httpError(400, "The start date must be before the end date");
    if (daySpan(from, to) > MAX_RANGE_DAYS) throw httpError(400, "Choose a period of 3 years or less");
    return { from, to };
  }
  const days = Math.min(365, Math.max(7, Math.floor(Number(p.get("days"))) || 30));
  const today = todayKey();
  return { from: addDays(today, 1 - days), to: today };
}

/**
 * Every figure for a period belongs to the orders DATED in that period. An order dated 30 December
 * that is tracked and paid in January still counts as processed and paid in December.
 */
export const GET = handle(async (req: Request) => {
  const user = await requireUser();
  const params = new URL(req.url).searchParams;
  const period = readPeriod(params);

  const scope: Prisma.OrderWhereInput[] = [orderScope(user)];
  const clientId = user.role === "ADMIN" ? params.get("clientId") : null;
  if (clientId) scope.push({ clientId });

  const all = await prisma.order.findMany({
    where: { AND: [...scope, { orderDate: { gte: dayDate(period.from), lte: dayDate(period.to) } }] },
    select: {
      status: true,
      paymentStatus: true,
      rate: true,
      purchasePrice: true,
      productUrl: true,
      quantity: true,
      orderDate: true,
      createdAt: true,
      completedAt: true,
      clientId: true,
      assignedToId: true,
      client: { select: { name: true } },
      assignedTo: { select: { name: true } },
    },
  });
  const rows = all.filter((o) => o.status !== "CANCELLED");

  const completed = rows.filter((o) => o.status === "COMPLETED");
  const processing = rows.filter((o) => o.status === "PROCESSING").length;
  const turnaround = completed.filter((o) => o.completedAt).map((o) => o.completedAt!.getTime() - o.createdAt.getTime());
  const counts = {
    total: rows.length,
    new: rows.length - processing - completed.length,
    processing,
    completed: completed.length,
    processed: processing + completed.length,
    trackingPending: rows.length - completed.length,
    cancelled: all.length - rows.length,
    avgHoursToComplete: turnaround.length
      ? Math.round((turnaround.reduce((a, b) => a + b, 0) / turnaround.length / 36e5) * 10) / 10
      : null,
  };

  const daily = daySpan(period.from, period.to) <= DAILY_SERIES_DAYS;
  const bucket = (key: string) => (daily ? key : key.slice(0, 7));
  const perBucket = new Map<string, number>();
  for (let d = period.from; d <= period.to; d = addDays(d, 1)) perBucket.set(bucket(d), 0);
  for (const o of rows) {
    const key = bucket(dayKey(o.orderDate));
    perBucket.set(key, (perBucket.get(key) ?? 0) + 1);
  }
  const series = [...perBucket].map(([date, orders]) => ({ date, orders }));

  const base = { role: user.role, period, unit: daily ? "day" : "month", counts, series };
  if (user.role === "TEAM") return ok(base);

  const [history, creditAgg] = await Promise.all([
    prisma.order.groupBy({
      by: ["orderDate", "status", "paymentStatus"],
      where: { AND: [...scope, { status: { not: "CANCELLED" } }] },
      _count: { _all: true },
      _sum: { rate: true },
    }),
    prisma.user.aggregate({
      where: { role: "CLIENT", ...(user.role === "CLIENT" ? { id: user.id } : clientId ? { id: clientId } : {}) },
      _sum: { creditBalance: true },
    }),
  ]);

  // One line per calendar month over all time, so an old month with money still pending is never hidden.
  const zero = () => ({ orders: 0, processed: 0, trackingPending: 0, pendingOrders: 0, paid: new Decimal(0), pending: new Decimal(0), notDue: new Decimal(0) });
  const byMonth = new Map<string, ReturnType<typeof zero>>();
  for (const g of history) {
    const key = dayKey(g.orderDate).slice(0, 7);
    const m = byMonth.get(key) ?? zero();
    const amount = new Decimal(g._sum.rate?.toString() ?? 0);
    const n = g._count._all;
    m.orders += n;
    if (g.status !== "NEW") m.processed += n;
    if (g.status !== "COMPLETED") m.trackingPending += n;
    if (g.paymentStatus === "PAID") m.paid = m.paid.plus(amount);
    else if (g.paymentStatus === "PENDING") {
      m.pending = m.pending.plus(amount);
      m.pendingOrders += n;
    } else m.notDue = m.notDue.plus(amount);
    byMonth.set(key, m);
  }
  const months = [...byMonth]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([month, m]) => ({ month, ...m, paid: toNumber(m.paid), pending: toNumber(m.pending), notDue: toNumber(m.notDue) }));

  const paid = rows.filter((o) => o.paymentStatus === "PAID");
  const pending = rows.filter((o) => o.paymentStatus === "PENDING");
  const notDue = rows.filter((o) => o.paymentStatus === "NOT_DUE");
  const money = {
    total: sum(rows.map((o) => o.rate)),
    paid: sum(paid.map((o) => o.rate)),
    paidOrders: paid.length,
    pending: sum(pending.map((o) => o.rate)),
    pendingOrders: pending.length,
    notDue: sum(notDue.map((o) => o.rate)),
    notDueOrders: notDue.length,
    allPending: toNumber([...byMonth.values()].reduce((s, m) => s.plus(m.pending), new Decimal(0))),
    allPendingOrders: months.reduce((s, m) => s + m.pendingOrders, 0),
    credit: toNumber(creditAgg._sum.creditBalance),
  };
  if (user.role === "CLIENT") return ok({ ...base, money, months });

  const billed = sum(completed.map((o) => o.rate));
  const purchaseCost = sum(completed.map((o) => o.purchasePrice));
  const group = (key: "client" | "team") => {
    const map = new Map<string, { id: string; name: string; orders: number; completed: number; billed: Decimal; cost: Decimal }>();
    for (const o of rows) {
      const id = key === "client" ? o.clientId : o.assignedToId;
      if (!id) continue;
      const name = key === "client" ? o.client.name : o.assignedTo?.name ?? "—";
      const entry = map.get(id) ?? { id, name, orders: 0, completed: 0, billed: new Decimal(0), cost: new Decimal(0) };
      entry.orders += 1;
      if (o.status === "COMPLETED") {
        entry.completed += 1;
        entry.billed = entry.billed.plus(o.rate.toString());
        if (o.purchasePrice) entry.cost = entry.cost.plus(o.purchasePrice.toString());
      }
      map.set(id, entry);
    }
    return [...map.values()]
      .map((e) => ({ ...e, billed: e.billed.toNumber(), cost: e.cost.toNumber() }))
      .sort((a, b) => b.orders - a.orders);
  };

  const products = new Map<string, { url: string; label: string; orders: number; units: number; clients: Set<string>; value: Decimal }>();
  for (const o of rows) {
    const label = productKey(o.productUrl);
    const p = products.get(label) ?? { url: o.productUrl, label, orders: 0, units: 0, clients: new Set<string>(), value: new Decimal(0) };
    p.orders += 1;
    p.units += o.quantity;
    p.clients.add(o.clientId);
    p.value = p.value.plus(o.rate.toString());
    products.set(label, p);
  }
  const topProducts = [...products.values()]
    .sort((a, b) => b.orders - a.orders || b.units - a.units || a.label.localeCompare(b.label))
    .slice(0, 10)
    .map((p) => ({ ...p, clients: p.clients.size, value: p.value.toNumber() }));

  return ok({
    ...base,
    topProducts,
    money: { ...money, billed, purchaseCost }, // billed is in PKR and purchaseCost in USD, so they are never subtracted.
    months,
    byClient: group("client"),
    byTeam: group("team"),
  });
});
