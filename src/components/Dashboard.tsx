"use client";
import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api, cn, fmtMoney, fmtUsd } from "@/lib/utils";
import { addDays, fmtDay, fmtDayShort, fmtMonth, fmtMonthShort, todayKey } from "@/lib/dates";
import { Card, ErrorNote, Input, Select, Stat } from "./ui";
import { useApp } from "./AppContext";

interface Group { id: string; name: string; orders: number; completed: number; billed: number; cost: number }
interface Product { url: string; label: string; orders: number; units: number; clients: number; value: number }
interface Month { month: string; orders: number; processed: number; trackingPending: number; paid: number; pending: number; notDue: number }
interface Money {
  total: number; paid: number; paidOrders: number; pending: number; pendingOrders: number; notDue: number; notDueOrders: number;
  allPending: number; allPendingOrders: number; credit: number; billed?: number; purchaseCost?: number;
}
interface Analytics {
  period: { from: string; to: string };
  unit: "day" | "month";
  counts: { total: number; new: number; processing: number; completed: number; processed: number; trackingPending: number; cancelled: number; avgHoursToComplete: number | null };
  series: { date: string; orders: number }[];
  money?: Money;
  months?: Month[];
  byClient?: Group[];
  byTeam?: Group[];
  topProducts?: Product[];
}

type Mode = "7" | "30" | "90" | "365" | "month" | "range";
const MODES: { value: Mode; label: string; name: string }[] = [
  { value: "7", label: "7D", name: "Last 7 days" },
  { value: "30", label: "30D", name: "Last 30 days" },
  { value: "90", label: "90D", name: "Last 90 days" },
  { value: "365", label: "1Y", name: "Last 12 months" },
  { value: "month", label: "By month", name: "By month" },
  { value: "range", label: "Custom", name: "Custom dates" },
];

const orders = (n: number) => `${n} order${n === 1 ? "" : "s"}`;
/** How the value of the period's orders splits into paid, pending and not due yet. */
function MoneySummary({ money, title, subtitle }: { money: Money; title: string; subtitle: string }) {
  const parts = [
    { label: "Paid", hint: orders(money.paidOrders), value: money.paid, color: "bg-[#0aac23]" },
    { label: "Payment pending", hint: orders(money.pendingOrders), value: money.pending, color: "bg-[#fbb315]" },
    { label: "Not due yet", hint: `${orders(money.notDueOrders)} waiting for tracking`, value: money.notDue, color: "bg-slate-400" },
  ];
  return (
    <Card className="p-6 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-5">
        <div>
          <h2 className="text-[13px] font-medium text-slate-600">{title}</h2>
          <p className="mt-1 text-4xl font-semibold tracking-tight text-slate-900 sm:text-5xl">{fmtMoney(money.total)}</p>
          <p className="mt-1.5 text-sm text-slate-600">{subtitle}</p>
        </div>
        <dl className="grid grid-cols-2 gap-6 sm:text-right">
          <div>
            <dt className="text-xs font-medium text-slate-600">Total pending, all time</dt>
            <dd className="mt-0.5 text-lg font-semibold text-slate-900">{fmtMoney(money.allPending)}</dd>
            <dd className="text-xs text-slate-600">{orders(money.allPendingOrders)}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-600">Account credit</dt>
            <dd className="mt-0.5 text-lg font-semibold text-slate-900">{fmtMoney(money.credit)}</dd>
          </div>
        </dl>
      </div>
      <div className="mt-6 flex h-2 gap-0.5 overflow-hidden rounded-full bg-slate-900/5" aria-hidden="true">
        {money.total > 0 && parts.filter((p) => p.value > 0).map((p) => <div key={p.label} className={cn("h-full", p.color)} style={{ flexGrow: p.value, flexBasis: 0 }} />)}
      </div>
      <dl className="mt-5 grid gap-4 sm:grid-cols-3">
        {parts.map((p) => (
          <div key={p.label}>
            <dt className="flex items-center gap-2 text-[13px] font-medium text-slate-600">
              <span className={cn("h-2.5 w-2.5 rounded-full", p.color)} aria-hidden="true" />
              {p.label}
            </dt>
            <dd className="mt-1 text-xl font-semibold tracking-tight text-slate-900">{fmtMoney(p.value)}</dd>
            <dd className="text-xs text-slate-600">{p.hint}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

const TH = "px-3 first:pl-5 last:pr-5 py-3 text-right font-medium first:text-left";
const TD = "px-3 first:pl-5 last:pr-5 py-3 text-right tabular-nums first:text-left";

function GlassTable({ title, note, head, empty, children }: { title: string; note?: string; head: string[]; empty: boolean; children: React.ReactNode }) {
  return (
    <Card className="overflow-hidden">
      <div className="px-5 pb-3 pt-5">
        <h2 className="text-base font-semibold tracking-tight text-slate-900">{title}</h2>
        {note && <p className="mt-0.5 text-[13px] text-slate-600">{note}</p>}
      </div>
      {empty ? (
        <p className="px-5 pb-5 text-sm text-slate-600">No orders yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className={cn("w-full text-sm text-slate-800", head.length > 5 ? "min-w-[560px]" : "min-w-[420px]")}>
            <thead className="border-y border-slate-900/5 text-xs text-slate-600"><tr>{head.map((h) => <th key={h} className={TH}>{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-900/5">{children}</tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function Breakdown({ title, rows, first }: { title: string; rows: Group[]; first: string }) {
  return (
    <GlassTable title={title} head={[first, "Orders", "Completed", "Billed", "Price (USD)"]} empty={rows.length === 0}>
      {rows.map((r) => (
        <tr key={r.id}>
          <td className={cn(TD, "font-medium text-slate-900")}>{r.name}</td>
          <td className={TD}>{r.orders}</td>
          <td className={TD}>{r.completed}</td>
          <td className={TD}>{fmtMoney(r.billed)}</td>
          <td className={TD}>{fmtUsd(r.cost)}</td>
        </tr>
      ))}
    </GlassTable>
  );
}

export function Dashboard() {
  const { role, clients, activeClientId } = useApp();
  const today = todayKey();
  const [mode, setMode] = useState<Mode>("30");
  const [month, setMonth] = useState(today.slice(0, 7));
  const [from, setFrom] = useState(addDays(today, -29));
  const [to, setTo] = useState(today);
  const [data, setData] = useState<Analytics | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (mode === "range" && (!from || !to)) return; // A date is still being typed.
    let live = true;
    const params = new URLSearchParams(mode === "month" ? { month } : mode === "range" ? { from, to } : { days: mode });
    if (role === "ADMIN" && activeClientId) params.set("clientId", activeClientId);
    setLoading(true);
    api<Analytics>(`/api/analytics?${params}`)
      .then((d) => { if (live) { setData(d); setError(null); } })
      .catch((e: Error) => { if (live) setError(e.message); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [mode, month, from, to, role, activeClientId]);

  const scope = role === "ADMIN" ? clients.find((c) => c.id === activeClientId)?.name ?? "All clients" : role === "CLIENT" ? "My orders" : "My performance";
  if (!data) return error ? <ErrorNote message={error} /> : <p className="text-sm text-slate-600">Loading…</p>;

  const { counts, money, period } = data;
  const thisMonth = today.slice(0, 7);
  // Team members get no month list from the API, so they choose from the last 12 months.
  const recent = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(`${thisMonth}-01T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() - i);
    return d.toISOString().slice(0, 7);
  });
  const monthOptions = [...new Set([...recent, month, ...(data.months ?? []).map((m) => m.month)])].sort().reverse();
  const overdue = (data.months ?? []).filter((m) => m.month < thisMonth && (m.pending > 0 || m.trackingPending > 0));
  const openMonth = (m: string) => {
    setMonth(m);
    setMode("month");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const bucketName = (v: string) => (data.unit === "month" ? fmtMonth(v) : fmtDay(v));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-slate-900">Dashboard</h1>
          <p className="mt-0.5 text-sm text-slate-600">{scope}</p>
        </div>
        <div className="flex max-w-full flex-col gap-2 sm:items-end">
          <div role="group" aria-label="Period" className="glass flex max-w-full overflow-x-auto rounded-full p-1">
            {MODES.map((m) => (
              <button
                key={m.value}
                type="button"
                title={m.name}
                aria-label={m.name}
                aria-pressed={mode === m.value}
                onClick={() => setMode(m.value)}
                className={cn(
                  "flex-1 whitespace-nowrap rounded-full px-2 py-1.5 text-xs sm:px-3.5 sm:text-[13px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/50",
                  mode === m.value ? "bg-white text-slate-900 shadow-[0_2px_8px_rgba(15,23,42,0.12)]" : "text-slate-600 hover:text-slate-900"
                )}
              >
                {m.label}
              </button>
            ))}
          </div>
          {mode === "month" && (
            <Select aria-label="Month" value={month} onChange={(e) => setMonth(e.target.value)} className="!w-auto">
              {monthOptions.map((m) => <option key={m} value={m}>{fmtMonth(m)}</option>)}
            </Select>
          )}
          {mode === "range" && (
            <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
              <Input aria-label="From date" type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className="!w-40" />
              to
              <Input aria-label="To date" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className="!w-40" />
            </div>
          )}
        </div>
      </div>
      <ErrorNote message={error} />

      <div className={cn("space-y-5 transition-opacity", loading && "opacity-60")} aria-busy={loading}>
        {money && (
          <MoneySummary
            money={money}
            title={mode === "month" ? `Order value, ${fmtMonth(period.from.slice(0, 7))}` : "Order value"}
            subtitle={`Orders dated ${fmtDay(period.from)} to ${fmtDay(period.to)}`}
          />
        )}

        <div className="grid grid-cols-2 gap-4 xl:grid-cols-5">
          <Stat label="Orders" value={counts.total} sub={counts.cancelled ? `${counts.cancelled} cancelled, not counted` : undefined} />
          <Stat label="Processed" value={counts.processed} sub={`${counts.new} still new`} />
          <Stat label="Completed" value={counts.completed} sub="Tracking added" />
          <Stat label="Tracking pending" value={counts.trackingPending} />
          <Stat label="Avg. completion" value={counts.avgHoursToComplete === null ? "—" : `${counts.avgHoursToComplete}h`} />
        </div>

        {role === "ADMIN" && money && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Stat label="Billed" value={fmtMoney(money.billed)} sub="Completed orders" />
            <Stat label="Processing price" value={fmtUsd(money.purchaseCost)} sub="Completed orders" />
          </div>
        )}

        <Card className="p-5 sm:p-6">
          <h2 className="text-base font-semibold tracking-tight text-slate-900">Orders per {data.unit}</h2>
          <div className="mt-4 h-64" role="img" aria-label={`Bar chart of orders per ${data.unit}. ${orders(counts.total)} in the selected period.`}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.series} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="rgba(15,23,42,0.08)" />
                <XAxis dataKey="date" tickFormatter={data.unit === "month" ? fmtMonthShort : fmtDayShort} minTickGap={32} tickLine={false} axisLine={{ stroke: "rgba(15,23,42,0.2)" }} tick={{ fontSize: 12, fill: "#475569" }} />
                <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: "#475569" }} />
                <Tooltip
                  labelFormatter={(v) => bucketName(String(v))}
                  cursor={{ fill: "rgba(15,23,42,0.05)" }}
                  formatter={(v) => [String(v), "Orders"]}
                  contentStyle={{ borderRadius: 14, border: "1px solid rgba(255,255,255,0.9)", background: "rgba(255,255,255,0.92)", boxShadow: "0 8px 24px rgba(15,23,42,0.14)", fontSize: 13 }}
                  itemStyle={{ color: "#0f172a" }}
                />
                <Bar dataKey="orders" fill="#2563eb" radius={[4, 4, 0, 0]} maxBarSize={24} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          {counts.total > 0 && (
            <details className="mt-3 text-[13px] text-slate-600">
              <summary className="w-fit cursor-pointer font-medium hover:text-slate-900">Show as list</summary>
              <ul className="mt-2 grid max-h-48 gap-x-6 gap-y-1 overflow-y-auto sm:grid-cols-3">
                {data.series.filter((s) => s.orders > 0).map((s) => (
                  <li key={s.date} className="flex justify-between gap-3"><span>{bucketName(s.date)}</span><span className="font-medium text-slate-900">{s.orders}</span></li>
                ))}
              </ul>
            </details>
          )}
        </Card>

        {data.months && (
          <GlassTable
            title="Month by month"
            note={
              overdue.length
                ? `Still open from earlier months: ${fmtMoney(overdue.reduce((s, m) => s + m.pending, 0))} payment pending, ${orders(overdue.reduce((s, m) => s + m.trackingPending, 0))} waiting for tracking.`
                : "Orders count in the month of their order date, even if they are tracked or paid later."
            }
            head={["Month", "Orders", "Processed", "Tracking pending", "Paid", "Payment pending"]}
            empty={data.months.length === 0}
          >
            {data.months.map((m) => (
              <tr key={m.month} className={cn(mode === "month" && m.month === month && "bg-brand-500/10")}>
                <td className={TD}><button type="button" onClick={() => openMonth(m.month)} className="font-medium text-brand-700 hover:underline">{fmtMonth(m.month)}</button></td>
                <td className={TD}>{m.orders}</td>
                <td className={TD}>{m.processed}</td>
                <td className={TD}>{m.trackingPending}</td>
                <td className={TD}>{fmtMoney(m.paid)}</td>
                <td className={cn(TD, m.pending > 0 && "font-semibold text-slate-900")}>{fmtMoney(m.pending)}</td>
              </tr>
            ))}
          </GlassTable>
        )}

        {data.topProducts && (
          <GlassTable
            title="Most ordered products"
            note="Top 10 in this period. The same product counts once, even if its links have different tracking codes."
            head={["Product link", "Orders", "Units", "Clients", "Order value"]}
            empty={data.topProducts.length === 0}
          >
            {data.topProducts.map((p, i) => (
              <tr key={p.label}>
                <td className={cn(TD, "max-w-[22rem]")}>
                  <span className="flex gap-2">
                    <span className="w-5 shrink-0 text-slate-500">{i + 1}</span>
                    <a href={p.url} title={p.label} target="_blank" rel="noopener noreferrer" className="truncate font-medium text-brand-700 hover:underline">{p.label}</a>
                  </span>
                </td>
                <td className={cn(TD, "font-semibold text-slate-900")}>{p.orders}</td>
                <td className={TD}>{p.units}</td>
                <td className={TD}>{p.clients}</td>
                <td className={TD}>{fmtMoney(p.value)}</td>
              </tr>
            ))}
          </GlassTable>
        )}

        {role === "ADMIN" && (
          <div className="grid gap-5 xl:grid-cols-2">
            <Breakdown title="By client" first="Client" rows={data.byClient ?? []} />
            <Breakdown title="By team member" first="Team member" rows={data.byTeam ?? []} />
          </div>
        )}
      </div>
    </div>
  );
}
