import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { ok, fail, handle, parseJson } from "@/lib/api";
import { httpError, requireUser } from "@/lib/session";
import { orderUpdateSchema } from "@/lib/validation";
import { audit } from "@/lib/audit";
import { customerNameFrom, lockOrder, orderInclude, orderScope, serializeOrder } from "@/lib/orders";
import { orderCharge, readQuantityRates } from "@/lib/rates";
import { decryptForOrder, encryptForOrder } from "@/lib/secure";
import { dayDate, dayKey, fmtDay } from "@/lib/dates";

export const dynamic = "force-dynamic";

export const GET = handle(async (_req: Request, ctx: { params: Promise<{ orderId: string }> }) => {
  const user = await requireUser();
  const { orderId } = await ctx.params;
  const order = await prisma.order.findFirst({
    where: { AND: [{ id: orderId }, orderScope(user)] },
    include: orderInclude,
  });
  if (!order) throw httpError(404);

  const eventWhere: Prisma.OrderEventWhereInput = { orderId };
  if (user.role === "CLIENT") eventWhere.clientVisible = true;
  if (user.role === "TEAM") eventWhere.teamVisible = true;
  const events = await prisma.orderEvent.findMany({
    where: eventWhere,
    orderBy: { createdAt: "desc" },
    select: { id: true, type: true, message: true, createdAt: true },
  });
  return ok({ ...serializeOrder(order, user.role), events });
});

/**
 * Clients can edit their own orders, and admins any order, until processing starts.
 * After that only an admin can change the order ID and order date.
 */
export const PATCH = handle(async (req: Request, ctx: { params: Promise<{ orderId: string }> }) => {
  const user = await requireUser("ADMIN", "CLIENT");
  const { orderId } = await ctx.params;
  const { cardInfo, clientReference, orderDate, ...body } = orderUpdateSchema.parse(await parseJson(req));

  const changed = await prisma.$transaction(async (tx) => {
    await lockOrder(tx, orderId);
    const current = await tx.order.findFirst({ where: { AND: [{ id: orderId }, orderScope(user)] } });
    if (!current) throw httpError(404);

    const editsDetails = Object.entries({ ...body, cardInfo, clientReference }).some(([k, v]) => k !== "orderNumber" && k !== "orderDate" && v !== undefined);
    const open = current.status === "NEW" && !current.archived;
    if (!open && (user.role !== "ADMIN" || editsDetails)) {
      throw httpError(409, "Orders can only be edited before processing starts");
    }

    const orderNumber = body.orderNumber ?? current.orderNumber;
    if (orderNumber !== current.orderNumber) {
      const clash = await tx.order.findUnique({
        where: { clientId_orderNumber: { clientId: current.clientId, orderNumber } },
        select: { id: true },
      });
      if (clash) throw httpError(409, `Order ID ${orderNumber} already exists for this client`);
    }

    const next = {
      orderNumber,
      customerDetails: body.customerDetails ?? current.customerDetails,
      productUrl: body.productUrl ?? current.productUrl,
      variantName: body.variantName ?? current.variantName,
      quantity: body.quantity ?? current.quantity,
      clientReference: user.role === "ADMIN" && clientReference !== undefined ? clientReference || null : current.clientReference,
    };
    const labels: Record<keyof typeof next, string> = {
      orderNumber: `order ID ${current.orderNumber} to ${next.orderNumber}`,
      customerDetails: "customer details",
      productUrl: "product link",
      variantName: "variant",
      quantity: `quantity ${current.quantity} to ${next.quantity}`,
      clientReference: "client reference",
    };
    const changes = (Object.keys(next) as (keyof typeof next)[]).filter((k) => next[k] !== current[k]).map((k) => labels[k]);
    if (cardInfo) changes.push("card info");
    const oldDate = dayKey(current.orderDate);
    if (orderDate && orderDate !== oldDate) changes.push(`order date ${fmtDay(oldDate)} to ${fmtDay(orderDate)}`);
    if (changes.length === 0) return null;

    // Card info is encrypted against the order ID, so it must be re-encrypted under a new one.
    let cardInfoEnc = current.cardInfoEnc;
    if (cardInfo) cardInfoEnc = encryptForOrder(cardInfo, orderNumber);
    else if (cardInfoEnc && orderNumber !== current.orderNumber) {
      cardInfoEnc = encryptForOrder(decryptForOrder(cardInfoEnc, current.orderNumber), orderNumber);
    }

    // A new quantity is charged at the client's rates. But if this order does not follow them, because its
    // rate was changed by hand or the client's rates changed since, it keeps its own rate per unit.
    let rate = current.rate.toString();
    if (next.quantity !== current.quantity) {
      const client = await tx.user.findUniqueOrThrow({ where: { id: current.clientId }, select: { ratePerOrder: true, quantityRates: true } });
      const charge = (q: number) => orderCharge(client.ratePerOrder?.toString() ?? 0, readQuantityRates(client.quantityRates), q);
      rate = charge(current.quantity).equals(rate)
        ? charge(next.quantity).toFixed(2)
        : current.rate.div(current.quantity).mul(next.quantity).toFixed(2);
    }

    await tx.order.update({
      where: { id: orderId },
      data: {
        ...next,
        orderDate: orderDate ? dayDate(orderDate) : undefined,
        customerName: customerNameFrom(next.customerDetails),
        cardInfoEnc,
        rate,
      },
    });
    await tx.orderEvent.create({
      data: { orderId, actorId: user.id, type: "EDITED", message: `Order edited: ${changes.join(", ")}` },
    });
    return changes;
  });
  if (changed === null) return fail("Nothing was changed", 422);

  await audit({ userId: user.id, action: "UPDATE", entity: "Order", entityId: orderId, meta: { changed } });
  const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId }, include: orderInclude });
  return ok(serializeOrder(order, user.role));
});
