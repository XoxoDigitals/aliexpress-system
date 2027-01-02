"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api, fmtDateTime, fmtMoney, fmtUsd, PAYMENT_LABELS } from "@/lib/utils";
import { Badge, Button, Card, CardBody, CardHeader, ErrorNote, Field, Input, Select } from "./ui";
import { useApp } from "./AppContext";
import { OrderForm } from "./OrderForm";
import { AddBoxForm, EditTrackingForm, PriceForm, ProcessForm, TrackingForm } from "./OrderBoxForms";
import { AccountNameForm } from "./AccountNameForm";
import { OrderDateField } from "./OrderDateField";
import { RateForm } from "./RateForm";
import { TrackingLinks } from "./TrackingLinks";
import type { OrderRow } from "./OrdersClient";

interface Detail extends OrderRow {
  customerDetails: string;
  productUrl: string;
  hasCard: boolean;
  updatedAt: string;
  processedAt: string | null;
  completedAt: string | null;
  paidAt?: string | null;
  archived: boolean;
  events: { id: string; message: string; createdAt: string }[];
}

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-medium text-slate-600">{label}</dt>
      <dd className="mt-0.5 break-words text-sm text-slate-900">{children || "—"}</dd>
    </div>
  );
}

const REVEAL_MS = 30_000;

function CardInfo({ orderId, hasCard, canReveal }: { orderId: string; hasCard: boolean; canReveal: boolean }) {
  const [value, setValue] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (value === null) return;
    const t = setTimeout(() => setValue(null), REVEAL_MS);
    return () => clearTimeout(t);
  }, [value]);

  async function reveal() {
    setError(null);
    try {
      const r = await api<{ cardInfo: string }>(`/api/orders/${orderId}/card`, { method: "POST", body: {} });
      setValue(r.cardInfo);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function copy() {
    if (value === null) return;
    await navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  if (!hasCard) return <p className="text-sm text-slate-600">Not available</p>;
  return (
    <div className="space-y-2">
      {value === null ? (
        <p className="text-sm tracking-widest text-slate-700" aria-label="Card info hidden">••••••••••••</p>
      ) : (
        <p className="whitespace-pre-wrap break-words rounded-xl bg-slate-900/5 p-2 font-mono text-sm text-slate-900">{value}</p>
      )}
      {canReveal && (
        <div className="flex gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={() => (value === null ? void reveal() : setValue(null))}>
            {value === null ? "Show" : "Hide"}
          </Button>
          {value !== null && <Button type="button" variant="secondary" size="sm" onClick={() => void copy()}>{copied ? "Copied" : "Copy"}</Button>}
        </div>
      )}
      <ErrorNote message={error} />
    </div>
  );
}

export function OrderDetail({ orderId }: { orderId: string }) {
  const { role, team } = useApp();
  const router = useRouter();
  const [order, setOrder] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [changingPrice, setChangingPrice] = useState(false);
  const [changingRate, setChangingRate] = useState(false);
  const [trackingBox, setTrackingBox] = useState<string | null>(null);
  const [renamingBox, setRenamingBox] = useState<string | null>(null);
  const [idDraft, setIdDraft] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setOrder(await api<Detail>(`/api/orders/${orderId}`));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [orderId]);
  useEffect(() => void load(), [load]);

  async function act(path: string, body: unknown, method: "POST" | "PATCH" = "POST") {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/orders/${orderId}/${path}`, { method, body });
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      await load(); // Also after a failure, which can mean someone else changed the order.
      setBusy(false);
    }
  }

  async function expire(boxIds: string[], what: string) {
    if (!order) return;
    const reset = boxIds.length === order.boxes.length;
    const effect = reset ? "The order goes back to New and unassigned." : "The other boxes stay as they are.";
    if (!window.confirm(`Mark ${what} as expired? Its account name, price and tracking are removed. ${effect}`)) return;
    if (reset && role === "TEAM") {
      // The order leaves this member's list, so there is nothing to reload here.
      setBusy(true);
      setError(null);
      try {
        await api(`/api/orders/${orderId}/expire`, { body: { boxIds } });
        router.push("/orders");
      } catch (e) {
        setError((e as Error).message);
        setBusy(false);
      }
      return;
    }
    await act("expire", { boxIds });
  }

  async function reassign(teamMemberId: string) {
    setBusy(true);
    setError(null);
    try {
      await api("/api/orders/assign", { body: { orderIds: [orderId], teamMemberId: teamMemberId || null } });
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function patch(body: unknown) {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/orders/${orderId}`, { method: "PATCH", body });
      await load();
      return true;
    } catch (err) {
      setError((err as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function saveOrderId(e: React.FormEvent) {
    e.preventDefault();
    if (await patch({ orderNumber: idDraft })) setIdDraft(null);
  }

  if (!order) return error ? <ErrorNote message={error} /> : <p className="text-sm text-slate-600">Loading…</p>;
  const canReassign = role === "ADMIN" && (order.status === "NEW" || order.status === "PROCESSING");
  const currentMissing = order.assignedTo && !team.some((t) => t.id === order.assignedTo?.id);

  const isNew = order.status === "NEW" && !order.archived;
  const canEdit = role !== "TEAM" && isNew;
  const canCancel = canEdit || (role === "ADMIN" && order.status === "PROCESSING");
  const canChangeRate = role === "ADMIN" && order.status !== "CANCELLED" && order.paymentStatus !== "PAID";
  const canEditBoxes =
    order.boxes.length > 0 &&
    (order.status === "PROCESSING" || order.status === "COMPLETED") &&
    (role === "ADMIN" || (role === "TEAM" && !order.archived));
  const canWork = role === "TEAM" || role === "ADMIN";
  const canExpire = canWork && order.status === "PROCESSING" && order.boxes.length > 0;
  const safeLink = /^https?:\/\//i.test(order.productUrl);

  return (
    <div className="space-y-5">
      <Link href={order.archived ? "/archive" : "/orders"} className="text-sm font-medium text-brand-700 hover:underline">
        ← Back
      </Link>
      <div className="flex flex-wrap items-center gap-3">
        {idDraft !== null ? (
          <form onSubmit={saveOrderId} className="flex flex-wrap items-center gap-2">
            <Input aria-label="Order ID" value={idDraft} maxLength={60} required autoFocus onChange={(e) => setIdDraft(e.target.value)} className="!w-64" />
            <Button type="submit" size="sm" disabled={busy}>Save</Button>
            <Button type="button" variant="secondary" size="sm" onClick={() => setIdDraft(null)}>Cancel</Button>
          </form>
        ) : (
          <>
            <h1 className="text-3xl font-semibold tracking-tight text-slate-900">{order.orderNumber}</h1>
            {role === "ADMIN" && !isNew && (
              <Button variant="ghost" size="sm" onClick={() => { setError(null); setIdDraft(order.orderNumber); }}>Edit ID</Button>
            )}
          </>
        )}
        <Badge status={order.status} />
        {order.flag && <Badge status={order.flag} />}
        {order.paymentStatus && <Badge status={order.paymentStatus}>{PAYMENT_LABELS[order.paymentStatus]}</Badge>}
        <div className="ml-auto flex gap-2">
          {canEdit && <Button variant="secondary" size="sm" disabled={busy} onClick={() => setEditing(true)}>Edit order</Button>}
          {canExpire && (
            <Button variant="secondary" size="sm" disabled={busy} onClick={() => void expire(order.boxes.map((b) => b.id), "the whole order")}>
              Mark order expired
            </Button>
          )}
          {canCancel && (
            <Button variant="secondary" size="sm" disabled={busy} onClick={() => { if (window.confirm("Cancel this order?")) void act("cancel", {}); }}>
              Cancel order
            </Button>
          )}
        </div>
      </div>
      <ErrorNote message={error} />
      {editing && <OrderForm order={order} onClose={() => { setEditing(false); void load(); }} onSaved={() => { setEditing(false); setError(null); void load(); }} />}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          {canWork && order.status === "NEW" && (
            <Card className="border-amber-200">
              <CardHeader><h2 className="font-semibold tracking-tight text-slate-900">Mark as Processing</h2></CardHeader>
              <CardBody>
                {order.flag === "EXPIRED" && !order.hasCard && (
                  <p className="mb-3 text-sm text-slate-600">
                    This order expired and its card info was deleted when it was first processed.{" "}
                    {role === "ADMIN" ? "To add it again, use Edit order." : "If you need it, ask an admin to add it again."}
                  </p>
                )}
                {role === "ADMIN" && !order.assignedTo ? (
                  <p className="text-sm text-slate-600">Choose a team member under Assigned to first.</p>
                ) : (
                  <ProcessForm key={order.quantity} quantity={order.quantity} hasCard={order.hasCard} busy={busy} onSubmit={(boxes) => void act("process", { boxes, updatedAt: order.updatedAt })} />
                )}
              </CardBody>
            </Card>
          )}
          {canWork && order.status === "PROCESSING" && (
            <Card className="border-emerald-200">
              <CardHeader><h2 className="font-semibold tracking-tight text-slate-900">Add tracking</h2></CardHeader>
              <CardBody>
                <TrackingForm boxes={order.boxes} quantity={order.quantity} busy={busy} onSubmit={(boxes, complete) => void act("tracking", { boxes, complete })} />
              </CardBody>
            </Card>
          )}
          {canWork && order.status === "PROCESSING" && order.boxes.length < order.quantity && (
            <Card>
              <CardHeader><h2 className="font-semibold tracking-tight text-slate-900">Add box {order.boxes.length + 1} of {order.quantity}</h2></CardHeader>
              <CardBody>
                <AddBoxForm key={order.boxes.length} busy={busy} onSubmit={(box) => void act("box", box)} />
              </CardBody>
            </Card>
          )}

          {canEditBoxes && changingPrice && (
            <Card>
              <CardHeader><h2 className="font-semibold tracking-tight text-slate-900">Change processing price</h2></CardHeader>
              <CardBody>
                <PriceForm
                  boxes={order.boxes}
                  busy={busy}
                  onCancel={() => setChangingPrice(false)}
                  onSubmit={async (boxes) => { if (await act("price", { boxes })) setChangingPrice(false); }}
                />
              </CardBody>
            </Card>
          )}

          <Card>
            <CardHeader><h2 className="font-semibold tracking-tight text-slate-900">Order details</h2></CardHeader>
            <CardBody>
              <dl className="grid gap-4 sm:grid-cols-2">
                {role !== "CLIENT" && <Info label="Client">{order.client?.name}</Info>}
                <OrderDateField value={order.orderDate} editable={role === "ADMIN" && !isNew} busy={busy} onSave={(orderDate) => patch({ orderDate })} />
                <Info label="Client reference">{order.clientReference}</Info>
                <Info label="Customer details"><span className="whitespace-pre-line">{order.customerDetails}</span></Info>
                <Info label="Product link">
                  {safeLink ? <a href={order.productUrl} target="_blank" rel="noopener noreferrer" className="text-brand-700 hover:underline">{order.productUrl}</a> : order.productUrl}
                </Info>
                <Info label="Variant">{order.variantName}</Info>
                <Info label="Quantity">{order.quantity}</Info>
                <div>
                  <dt className="text-xs font-medium text-slate-600">Card info</dt>
                  <dd className="mt-0.5">
                    <CardInfo key={order.status} orderId={order.id} hasCard={order.hasCard} canReveal={canWork && order.status === "NEW"} />
                  </dd>
                </div>
              </dl>
            </CardBody>
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader><h2 className="font-semibold tracking-tight text-slate-900">Fulfilment</h2></CardHeader>
            <CardBody>
              <dl className="space-y-3">
                {canReassign ? (
                  <Field label="Assigned to">
                    <Select aria-label="Assign or reassign team member" value={order.assignedTo?.id ?? ""} disabled={busy} onChange={(e) => void reassign(e.target.value)}>
                      <option value="">Unassigned</option>
                      {currentMissing && <option value={order.assignedTo!.id}>{order.assignedTo!.name} (inactive)</option>}
                      {team.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </Select>
                  </Field>
                ) : (
                  role === "ADMIN" && <Info label="Assigned to">{order.assignedTo?.name}</Info>
                )}
                {order.boxes.length === 0 && <Info label="Account name">{null}</Info>}
                {order.boxes.map((b, i) => (
                  <div key={b.id} className={order.boxes.length > 1 ? "space-y-2 rounded-2xl border border-slate-900/10 bg-white/40 p-3" : "space-y-3"}>
                    {order.boxes.length > 1 && <p className="text-xs font-semibold text-slate-700">Box {i + 1}</p>}
                    {canEditBoxes && renamingBox === b.id ? (
                      <AccountNameForm
                        accountName={b.accountName}
                        busy={busy}
                        onCancel={() => setRenamingBox(null)}
                        onSubmit={async (accountName) => { if (await act("account", { boxId: b.id, accountName })) setRenamingBox(null); }}
                      />
                    ) : (
                      <>
                        <Info label="Account name">{b.accountName}</Info>
                        {canEditBoxes && (
                          <div className="flex flex-wrap gap-2">
                            <Button type="button" variant="secondary" size="sm" onClick={() => setRenamingBox(b.id)}>Change name</Button>
                            {canExpire && order.boxes.length > 1 && (
                              <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => void expire([b.id], `box ${i + 1} (${b.accountName})`)}>Mark expired</Button>
                            )}
                          </div>
                        )}
                      </>
                    )}
                    {canEditBoxes && b.trackingNumber && trackingBox === b.id ? (
                      <EditTrackingForm
                        box={b}
                        busy={busy}
                        onCancel={() => setTrackingBox(null)}
                        onSubmit={async (tracking) => { if (await act("tracking", { boxId: b.id, ...tracking }, "PATCH")) setTrackingBox(null); }}
                      />
                    ) : (
                      <>
                        <Info label="Tracking"><TrackingLinks boxes={[b]} showCarrier /></Info>
                        {canEditBoxes && b.trackingNumber && (
                          <Button type="button" variant="secondary" size="sm" onClick={() => setTrackingBox(b.id)}>Edit tracking</Button>
                        )}
                      </>
                    )}
                    {order.boxes.length > 1 && b.price !== undefined && <Info label="Processing price">{fmtUsd(b.price)}</Info>}
                  </div>
                ))}
                {role !== "TEAM" && <Info label={order.quantity > 1 ? `Rate for ${order.quantity} units` : "Rate"}>{fmtMoney(order.rate)}</Info>}
                {canChangeRate && order.rate !== undefined && (changingRate ? (
                  <RateForm
                    rate={order.rate}
                    quantity={order.quantity}
                    busy={busy}
                    onCancel={() => setChangingRate(false)}
                    onSubmit={async (rate) => { if (await act("rate", { rate })) setChangingRate(false); }}
                  />
                ) : (
                  <Button type="button" variant="secondary" size="sm" onClick={() => setChangingRate(true)}>Change rate</Button>
                ))}
                {order.purchasePrice !== undefined && <Info label={order.boxes.length > 1 ? "Total processing price" : "Processing price"}>{fmtUsd(order.purchasePrice)}</Info>}
                {canEditBoxes && !changingPrice && (
                  <Button type="button" variant="secondary" size="sm" onClick={() => setChangingPrice(true)}>Change processing price</Button>
                )}
                {role !== "TEAM" && order.paidAt && <Info label="Paid">{fmtDateTime(order.paidAt)}</Info>}
              </dl>
            </CardBody>
          </Card>
          <Card>
            <CardHeader><h2 className="font-semibold tracking-tight text-slate-900">Timeline</h2></CardHeader>
            <CardBody>
              <ol className="space-y-3">
                {order.events.map((ev) => (
                  <li key={ev.id}>
                    <p className="text-sm text-slate-800">{ev.message}</p>
                    <p className="text-xs text-slate-600">{fmtDateTime(ev.createdAt)}</p>
                  </li>
                ))}
              </ol>
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}
