import { prisma } from "../src/lib/prisma";
try {
  const [ledgers, users] = await Promise.all([prisma.ledger.count(), prisma.user.count()]);
  if (ledgers > 0 || users > 0) {
    throw new Error("Database already contains application data. Seed/import is disabled to protect existing records and administrator credentials.");
  }
  throw new Error("Initial data import requires a separately reviewed import procedure. No records were changed.");
} finally {
  await prisma.$disconnect();
}
