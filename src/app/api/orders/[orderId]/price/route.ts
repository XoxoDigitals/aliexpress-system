import { prisma } from "@/lib/db";
import { ok, handle, parseJson } from "@/lib/api";
import { httpError, requireUser } from "@/lib/session";
import { priceSchema } from "@/lib/validation";
import { audit } from "@/lib/audit";
import { lockOrder, orderInclude, orderScope, serializeOrder, syncOrderSummary } from "@/lib/orders";

export const dynamic = "force-dynamic";

/** Corrects the processing price of one or more boxes. The client's rate is never affected. */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ orderId: string }> }) => {
  const user = await requireUser("TEAM", "ADMIN");
  const { orderId } = await ctx.params;
  const body = priceSchema.parse(await parseJson(req));

  const { order, before } = await prisma.$transaction(async (tx) => {
    await lockOrder(tx, orderId);
    const current = await tx.order.findFirst({
      where: {
        AND: [
          { id: orderId, status: { in: ["PROCESSING", "COMPLETED"] } },
          user.role === "TEAM" ? { archived: false } : {},
          orderScope(user),
        ],
      },
      select: { purchasePrice: true },
    });
    if (!current) throw httpError(409, "The price of this order can't be changed now");
    for (const b of body.boxes) {
      const saved = await tx.orderBox.updateMany({ where: { id: b.id, orderId }, data: { price: b.price } });
      if (saved.count !== 1) throw httpError(409, "This order has changed. Reload the page and try again");
    }
    await syncOrderSummary(tx, orderId);
    await tx.orderEvent.create({
      data: { orderId, actorId: user.id, type: "PRICE_CHANGED", message: `Processing price updated by ${user.name}`, clientVisible: false },
    });
    return {
      before: current.purchasePrice?.toString() ?? null,
      order: await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: orderInclude }),
    };
  });

  await audit({
    userId: user.id,
    action: "PRICE_CHANGE",
    entity: "Order",
    entityId: orderId,
    meta: { from: before, to: order.purchasePrice?.toString() ?? null },
  });
  return ok(serializeOrder(order, user.role));
});
