import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { ok, fail, handle, parseJson } from "@/lib/api";
import { requireUser } from "@/lib/session";
import { changePasswordSchema } from "@/lib/validation";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

/** Any signed-in user can change their own password by confirming the current one. */
export const POST = handle(async (req: Request) => {
  const user = await requireUser();
  const { currentPassword, newPassword } = changePasswordSchema.parse(await parseJson(req));
  const { passwordHash } = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { passwordHash: true } });
  if (!(await bcrypt.compare(currentPassword, passwordHash))) return fail("Current password is incorrect", 422);
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(newPassword, 12) } });
  await audit({ userId: user.id, action: "CHANGE_PASSWORD", entity: "User", entityId: user.id });
  return ok({ changed: true });
});
