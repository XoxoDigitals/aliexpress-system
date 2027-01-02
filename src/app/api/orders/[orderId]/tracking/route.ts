import { prisma } from "@/lib/db";
import { ok, handle, parseJson } from "@/lib/api";
import { httpError, requireUser } from "@/lib/session";
import { trackingEditSchema, trackingSchema } from "@/lib/validation";
import { audit } from "@/lib/audit";
import { applyCreditToOrder, lockClient, lockOrder, orderInclude, orderScope, serializeOrder, syncOrderSummary } from "@/lib/orders";

export const dynamic = "force-dynamic";

/**
 * Saves tracking for some or all boxes. The order completes once every box has a tracking number
 * and there is a box for every unit, or the user confirms that no more boxes are coming.
 */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ orderId: string }> }) => {
  const user = await requireUser("TEAM", "ADMIN");
  const { orderId } = await ctx.params;
  const body = trackingSchema.parse(await parseJson(req));

  const { order, completed } = await prisma.$transaction(async (tx) => {
    // Client before order, the same sequence payments and rate changes use, so they cannot deadlock.
    const target = await tx.order.findFirst({ where: { AND: [{ id: orderId }, orderScope(user)] }, select: { clientId: true } });
    if (!target) throw httpError(409, "Order must be processing before adding tracking");
    await lockClient(tx, target.clientId);
    await lockOrder(tx, orderId);
    const current = await tx.order.findFirst({
      where: { AND: [{ id: orderId, status: "PROCESSING", archived: false }, orderScope(user)] },
      select: { clientId: true, quantity: true },
    });
    if (!current) throw httpError(409, "Order must be processing before adding tracking");

    for (const b of body.boxes) {
      const saved = await tx.orderBox.updateMany({
        where: { id: b.id, orderId },
        data: { trackingNumber: b.trackingNumber, carrier: b.carrier },
      });
      if (saved.count !== 1) throw httpError(409, "This order has changed. Reload the page and try again");
    }
    const boxes = await syncOrderSummary(tx, orderId);
    const completed = boxes.every((b) => b.trackingNumber) && (body.complete || boxes.length >= current.quantity);
    if (!completed && body.boxes.length === 0) throw httpError(409, "Add tracking to every box before completing the order");
    if (completed) {
      await tx.order.update({
        where: { id: orderId },
        data: { status: "COMPLETED", expiredBoxes: 0, paymentStatus: "PENDING", completedById: user.id, completedAt: new Date() },
      });
    }
    await tx.orderEvent.create({
      data: {
        orderId,
        actorId: user.id,
        type: completed ? "COMPLETED" : "TRACKING",
        message: body.boxes.length ? `Tracking added: ${body.boxes.map((b) => b.trackingNumber).join(", ")}` : "Order completed",
      },
    });
    if (completed) await applyCreditToOrder(tx, orderId, current.clientId, user.id);
    return { completed, order: await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: orderInclude }) };
  });

  await audit({ userId: user.id, action: completed ? "COMPLETE" : "TRACKING", entity: "Order", entityId: orderId });
  return ok(serializeOrder(order, user.role));
});

/** Corrects a tracking number that was already saved. Status, payment and completion date stay as they are. */
export const PATCH = handle(async (req: Request, ctx: { params: Promise<{ orderId: string }> }) => {
  const user = await requireUser("TEAM", "ADMIN");
  const { orderId } = await ctx.params;
  const { boxId, trackingNumber, carrier } = trackingEditSchema.parse(await parseJson(req));

  const { order, before } = await prisma.$transaction(async (tx) => {
    await lockOrder(tx, orderId);
    const box = await tx.orderBox.findFirst({
      where: {
        id: boxId,
        orderId,
        trackingNumber: { not: null }, // A first tracking number must go through POST, which handles completion.
        order: {
          AND: [
            { status: { in: ["PROCESSING", "COMPLETED"] } },
            user.role === "TEAM" ? { archived: false } : {},
            orderScope(user),
          ],
        },
      },
      select: { trackingNumber: true, carrier: true },
    });
    if (!box) throw httpError(409, "The tracking of this order can't be changed now");
    await tx.orderBox.update({ where: { id: boxId }, data: { trackingNumber, carrier } });
    await syncOrderSummary(tx, orderId);
    await tx.orderEvent.create({
      data: {
        orderId,
        actorId: user.id,
        type: "TRACKING_CHANGED",
        message: box.trackingNumber === trackingNumber ? `Carrier changed for ${trackingNumber}` : `Tracking changed: ${box.trackingNumber} to ${trackingNumber}`,
      },
    });
    return { before: box, order: await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: orderInclude }) };
  });

  await audit({ userId: user.id, action: "TRACKING_CHANGE", entity: "Order", entityId: orderId, meta: { boxId, from: before, to: { trackingNumber, carrier } } });
  return ok(serializeOrder(order, user.role));
});
