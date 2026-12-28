import { prisma } from "@/lib/db";
import { ok, handle, parseJson } from "@/lib/api";
import { httpError, requireUser } from "@/lib/session";
import { processSchema } from "@/lib/validation";
import { audit } from "@/lib/audit";
import { lockOrder, orderInclude, orderScope, serializeOrder, syncOrderSummary } from "@/lib/orders";

export const dynamic = "force-dynamic";

/** Starts processing with one box per purchase, up to the order's quantity. */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ orderId: string }> }) => {
  const user = await requireUser("TEAM", "ADMIN");
  const { orderId } = await ctx.params;
  const { boxes, updatedAt } = processSchema.parse(await parseJson(req));

  const order = await prisma.$transaction(async (tx) => {
    await lockOrder(tx, orderId);
    const current = await tx.order.findFirst({
      where: { AND: [{ id: orderId, status: "NEW", archived: false, assignedToId: { not: null } }, orderScope(user)] },
      select: { quantity: true, updatedAt: true, expiredBoxes: true, reprocessed: true },
    });
    if (!current) throw httpError(409, "Order must be new and assigned before processing");
    if (current.updatedAt.toISOString() !== updatedAt) {
      throw httpError(409, "This order was changed after you opened it. Check the updated details, then try again");
    }
    if (boxes.length > current.quantity) throw httpError(422, `Use at most ${current.quantity} account(s) for this order`);
    await tx.order.update({
      where: { id: orderId },
      data: {
        status: "PROCESSING",
        processedById: user.id,
        processedAt: new Date(),
        expiredBoxes: 0,
        reprocessed: current.reprocessed || current.expiredBoxes > 0,
        cardInfoEnc: null, // Destroyed in the same transaction that starts processing.
        boxes: { create: boxes.map((b, i) => ({ position: i + 1, accountName: b.accountName, price: b.price })) },
      },
    });
    await syncOrderSummary(tx, orderId);
    await tx.orderEvent.create({
      data: {
        orderId,
        actorId: user.id,
        type: "PROCESSING",
        message: `Processing with account ${[...new Set(boxes.map((b) => b.accountName))].join(", ")}`,
      },
    });
    return tx.order.findUniqueOrThrow({ where: { id: orderId }, include: orderInclude });
  });

  await audit({ userId: user.id, action: "PROCESS", entity: "Order", entityId: orderId });
  return ok(serializeOrder(order, user.role));
});
