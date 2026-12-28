import { prisma } from "@/lib/db";
import { ok, handle, parseJson } from "@/lib/api";
import { httpError, requireUser } from "@/lib/session";
import { expireSchema } from "@/lib/validation";
import { audit } from "@/lib/audit";
import { lockOrder, orderInclude, orderScope, serializeOrder, syncOrderSummary } from "@/lib/orders";

export const dynamic = "force-dynamic";

/**
 * Removes expired boxes so they can be processed again. When no box is left, the order goes back
 * to NEW and unassigned, ready for an admin to give to any team member.
 */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ orderId: string }> }) => {
  const user = await requireUser("TEAM", "ADMIN");
  const { orderId } = await ctx.params;
  const boxIds = [...new Set(expireSchema.parse(await parseJson(req)).boxIds)];

  const { order, removed } = await prisma.$transaction(async (tx) => {
    await lockOrder(tx, orderId);
    const current = await tx.order.findFirst({
      where: { AND: [{ id: orderId, status: "PROCESSING", archived: false }, orderScope(user)] },
      select: { boxes: { orderBy: { position: "asc" } } },
    });
    if (!current) throw httpError(409, "Only orders in processing can be marked expired");
    const removed = current.boxes.filter((b) => boxIds.includes(b.id));
    if (removed.length !== boxIds.length) throw httpError(409, "This order has changed. Reload the page and try again");

    await tx.orderBox.deleteMany({ where: { orderId, id: { in: boxIds } } });
    await syncOrderSummary(tx, orderId);
    const reset = removed.length === current.boxes.length;
    await tx.order.update({
      where: { id: orderId },
      data: {
        expiredBoxes: { increment: removed.length },
        ...(reset ? { status: "NEW", assignedToId: null, processedById: null, processedAt: null } : {}),
      },
    });
    await tx.orderEvent.create({
      data: {
        orderId,
        actorId: user.id,
        type: "EXPIRED",
        message: `Marked expired by ${user.name}: ${removed.map((b) => b.accountName).join(", ")}${reset ? ". Order reset and unassigned" : ""}`,
        clientVisible: false,
      },
    });
    return { removed, order: await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: orderInclude }) };
  });

  // The boxes are gone from the order, so the audit log keeps what they held.
  await audit({
    userId: user.id,
    action: "EXPIRE",
    entity: "Order",
    entityId: orderId,
    meta: { boxes: removed.map((b) => ({ accountName: b.accountName, price: b.price.toString(), trackingNumber: b.trackingNumber })) },
  });
  return ok(serializeOrder(order, user.role));
});
