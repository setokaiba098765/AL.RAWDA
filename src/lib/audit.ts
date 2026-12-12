import { prisma } from "@/lib/prisma";

export async function audit(input: {
  ledgerCode?: string; userId?: string; action: string; entity: string; entityId?: string;
  beforeData?: unknown; afterData?: unknown; reason?: string;
}) {
  await prisma.auditLog.create({ data: {
    ledgerCode: input.ledgerCode, userId: input.userId, action: input.action, entity: input.entity,
    entityId: input.entityId, beforeData: input.beforeData === undefined ? undefined : JSON.stringify(input.beforeData),
    afterData: input.afterData === undefined ? undefined : JSON.stringify(input.afterData), reason: input.reason,
  } });
}
