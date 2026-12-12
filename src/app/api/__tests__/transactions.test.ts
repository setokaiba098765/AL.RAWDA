import { beforeEach, describe, expect, it, vi } from "vitest";

const { getSessionMock, resolveLedgerMock, findMovementMock, findContractMock } = vi.hoisted(() => ({
  getSessionMock: vi.fn(), resolveLedgerMock: vi.fn(), findMovementMock: vi.fn(), findContractMock: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ getSession: getSessionMock }));
vi.mock("@/lib/ledger", () => ({ resolveLedger: resolveLedgerMock }));
vi.mock("@/lib/audit", () => ({ audit: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { movementType: { findFirst: findMovementMock }, contract: { findFirst: findContractMock } } }));

import { POST } from "@/app/api/[ledger]/transactions/route";
import { POST as voidTransaction } from "@/app/api/[ledger]/transactions/[id]/void/route";

describe("صلاحيات وقيود دفتر الحركة", () => {
  beforeEach(() => {
    vi.clearAllMocks(); resolveLedgerMock.mockResolvedValue({ code: "SAR" });
    findMovementMock.mockResolvedValue({ id: "movement" }); findContractMock.mockResolvedValue(null);
  });

  it("يرفض إدخال حركة لمستخدم القراءة فقط برمز 403", async () => {
    getSessionMock.mockResolvedValue({ id: "u1", role: "READ_ONLY" });
    const request = new Request("http://local/api/sar/transactions", { method: "POST", body: "{}" });
    const response = await POST(request, { params: Promise.resolve({ ledger: "sar" }) });
    expect(response.status).toBe(403);
  });

  it("يرفض الإلغاء التدقيقي من موظف الإدخال برمز 403", async () => {
    getSessionMock.mockResolvedValue({ id: "u2", role: "DATA_ENTRY" });
    const request = new Request("http://local/api/sar/transactions/t1/void", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason: "سبب" }) });
    const response = await voidTransaction(request, { params: Promise.resolve({ ledger: "sar", id: "t1" }) });
    expect(response.status).toBe(403);
  });

  it("يرفض ربط عقد من دفتر يمني بطلب على الدفتر السعودي", async () => {
    getSessionMock.mockResolvedValue({ id: "u2", role: "DATA_ENTRY" });
    const request = new Request("http://local/api/sar/transactions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "تحصيل قسط", date: "2026-12-11", amount: "10", contractNumber: "YE-004" }) });
    const response = await POST(request, { params: Promise.resolve({ ledger: "sar" }) });
    expect(response.status).toBe(400);
    expect(findContractMock).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ ledgerCode: "SAR", contractNumber: "YE-004" }) }));
  });
});
