import { prisma } from "@/lib/db";
import { ok, handle } from "@/lib/api";
import { httpError, requireUser } from "@/lib/session";
import { audit } from "@/lib/audit";
import { orderInclude, orderScope, serializeOrder } from "@/lib/orders";

export const dynamic = "force-dynamic";

/** Clients can cancel their own orders before processing starts. Admins can also cancel while processing. */
export const POST = handle(async (_req: Request, ctx: { params: Promise<{ orderId: string }> }) => {
  const user = await requireUser("ADMIN", "CLIENT");
  const { orderId } = await ctx.params;
  const order = await prisma.$transaction(async (tx) => {
    const moved = await tx.order.updateMany({
      where: {
        AND: [
          { id: orderId, status: { in: user.role === "ADMIN" ? ["NEW", "PROCESSING"] : ["NEW"] }, archived: false },
          orderScope(user),
        ],
      },
      data: { status: "CANCELLED", paymentStatus: "NOT_DUE", archived: true, archivedAt: new Date(), cardInfoEnc: null },
    });
    if (moved.count !== 1) throw httpError(409, user.role === "ADMIN" ? "Only open orders can be cancelled" : "Orders can only be cancelled before processing starts");
    await tx.orderEvent.create({ data: { orderId, actorId: user.id, type: "CANCELLED", message: "Order cancelled" } });
    return tx.order.findUniqueOrThrow({ where: { id: orderId }, include: orderInclude });
  });
  await audit({ userId: user.id, action: "CANCEL", entity: "Order", entityId: orderId });
  return ok(serializeOrder(order, user.role));
});
