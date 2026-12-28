import { prisma } from "@/lib/db";
import { ok, handle, parseJson } from "@/lib/api";
import { httpError, requireUser } from "@/lib/session";
import { accountNameSchema } from "@/lib/validation";
import { audit } from "@/lib/audit";
import { lockOrder, orderInclude, orderScope, serializeOrder, syncOrderSummary } from "@/lib/orders";

export const dynamic = "force-dynamic";

/** Corrects the account name of one box. */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ orderId: string }> }) => {
  const user = await requireUser("TEAM", "ADMIN");
  const { orderId } = await ctx.params;
  const { boxId, accountName } = accountNameSchema.parse(await parseJson(req));

  const { order, before } = await prisma.$transaction(async (tx) => {
    await lockOrder(tx, orderId);
    const box = await tx.orderBox.findFirst({
      where: {
        id: boxId,
        orderId,
        order: {
          AND: [
            { status: { in: ["PROCESSING", "COMPLETED"] } },
            user.role === "TEAM" ? { archived: false } : {},
            orderScope(user),
          ],
        },
      },
      select: { accountName: true },
    });
    if (!box) throw httpError(409, "The account name of this order can't be changed now");
    await tx.orderBox.update({ where: { id: boxId }, data: { accountName } });
    await syncOrderSummary(tx, orderId);
    await tx.orderEvent.create({
      data: { orderId, actorId: user.id, type: "ACCOUNT_CHANGED", message: `Account name updated by ${user.name}`, clientVisible: false },
    });
    return {
      before: box.accountName,
      order: await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: orderInclude }),
    };
  });

  await audit({ userId: user.id, action: "ACCOUNT_NAME_CHANGE", entity: "Order", entityId: orderId, meta: { boxId, from: before, to: accountName } });
  return ok(serializeOrder(order, user.role));
});
