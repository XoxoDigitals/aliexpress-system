import { Decimal } from "decimal.js";
import { prisma } from "@/lib/db";
import { ok, handle, parseJson } from "@/lib/api";
import { httpError, requireUser } from "@/lib/session";
import { rateSchema } from "@/lib/validation";
import { audit } from "@/lib/audit";
import { applyCreditToOrder, lockClient, lockOrder, orderInclude, serializeOrder } from "@/lib/orders";

export const dynamic = "force-dynamic";

/** Admin only: changes the client's total charge for one unpaid order. The client's own rate is not affected. */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ orderId: string }> }) => {
  const admin = await requireUser("ADMIN");
  const { orderId } = await ctx.params;
  const rate = new Decimal(rateSchema.parse(await parseJson(req)).rate).toDecimalPlaces(2);

  const { order, before } = await prisma.$transaction(async (tx) => {
    const target = await tx.order.findUnique({ where: { id: orderId }, select: { clientId: true } });
    if (!target) throw httpError(404);
    // Client before order, as payments do, so a payment cannot settle the old rate halfway through.
    await lockClient(tx, target.clientId);
    await lockOrder(tx, orderId);
    const current = await tx.order.findUniqueOrThrow({
      where: { id: orderId },
      select: { rate: true, status: true, paymentStatus: true, updatedAt: true },
    });
    if (current.status === "CANCELLED") throw httpError(409, "The rate of a cancelled order can't be changed");
    if (current.paymentStatus === "PAID") throw httpError(409, "This order is already paid, so its rate can't be changed");

    await tx.order.update({
      where: { id: orderId },
      // updatedAt is kept: the team must not be told that a rate they cannot see has changed.
      data: { rate: rate.toFixed(2), updatedAt: current.updatedAt },
    });
    await tx.orderEvent.create({
      data: {
        orderId,
        actorId: admin.id,
        type: "RATE_CHANGED",
        message: `Rate changed from Rs ${current.rate.toFixed(2)} to Rs ${rate.toFixed(2)}`,
        clientVisible: false,
        teamVisible: false,
      },
    });
    // Existing credit may cover a lower rate.
    await applyCreditToOrder(tx, orderId, target.clientId, admin.id);
    return {
      before: current.rate.toFixed(2),
      order: await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: orderInclude }),
    };
  });

  await audit({ userId: admin.id, action: "RATE_CHANGE", entity: "Order", entityId: orderId, meta: { from: before, to: rate.toFixed(2) } });
  return ok(serializeOrder(order, admin.role));
});
