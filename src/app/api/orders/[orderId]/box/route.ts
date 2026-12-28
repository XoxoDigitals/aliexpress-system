import { prisma } from "@/lib/db";
import { ok, handle, parseJson } from "@/lib/api";
import { httpError, requireUser } from "@/lib/session";
import { boxSchema } from "@/lib/validation";
import { audit } from "@/lib/audit";
import { lockOrder, orderInclude, orderScope, serializeOrder, syncOrderSummary } from "@/lib/orders";

export const dynamic = "force-dynamic";

/** Adds one more box to an order that is already processing, up to the order's quantity. */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ orderId: string }> }) => {
  const user = await requireUser("TEAM", "ADMIN");
  const { orderId } = await ctx.params;
  const { accountName, price } = boxSchema.parse(await parseJson(req));

  const order = await prisma.$transaction(async (tx) => {
    await lockOrder(tx, orderId);
    const current = await tx.order.findFirst({
      where: { AND: [{ id: orderId, status: "PROCESSING", archived: false }, orderScope(user)] },
      select: { quantity: true, expiredBoxes: true, boxes: { select: { position: true } } },
    });
    if (!current) throw httpError(409, "Boxes can only be added while the order is processing");
    if (current.boxes.length >= current.quantity) throw httpError(409, "This order already has a box for every unit");
    const position = Math.max(0, ...current.boxes.map((b) => b.position)) + 1;
    await tx.orderBox.create({ data: { orderId, position, accountName, price } });
    if (current.expiredBoxes > 0) {
      await tx.order.update({ where: { id: orderId }, data: { expiredBoxes: { decrement: 1 }, reprocessed: true } });
    }
    await syncOrderSummary(tx, orderId);
    await tx.orderEvent.create({
      data: { orderId, actorId: user.id, type: "BOX_ADDED", message: `Box added with account ${accountName}` },
    });
    return tx.order.findUniqueOrThrow({ where: { id: orderId }, include: orderInclude });
  });

  await audit({ userId: user.id, action: "BOX_ADD", entity: "Order", entityId: orderId });
  return ok(serializeOrder(order, user.role));
});
