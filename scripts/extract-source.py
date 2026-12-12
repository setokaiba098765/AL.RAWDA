import json, glob, os, re
from decimal import Decimal
from openpyxl import load_workbook

TX = "\u0627\u0644\u062d\u0631\u0643\u0627\u062a"
SALE = "\u062a\u0633\u062c\u064a\u0644 \u0639\u0642\u062f \u0628\u064a\u0639"
PURCHASE = "\u0634\u0631\u0627\u0621 \u0639\u0642\u062f"
COMM = "\u0639\u0645\u0648\u0644\u0629 \u0645\u0628\u064a\u0639\u0627\u062a"
PAYMENT = "\u062a\u062d\u0635\u064a\u0644 \u0642\u0633\u0637"
UNKNOWN = "\u062a\u0648\u0631\u064a\u062f \u0645\u062c\u0647\u0648\u0644 \u0627\u0644\u0645\u0635\u062f\u0631"

def clean(v):
    if isinstance(v, str):
        return re.sub(r"\s+", " ", v).strip() or None
    return v

def decimal_str(v):
    if v is None: return None
    return str(Decimal(str(v)))

out = {"ledgers": []}
for path in glob.glob("*.xlsx"):
    if "\u0627\u0644\u0633\u0639\u0648\u062f\u064a" in path:
        code, name = "SAR", "\u0627\u0644\u0646\u0638\u0627\u0645 \u0627\u0644\u0633\u0639\u0648\u062f\u064a"
    elif "\u0627\u0644\u064a\u0645\u0646\u064a" in path:
        code, name = "YER", "\u0627\u0644\u0646\u0638\u0627\u0645 \u0627\u0644\u064a\u0645\u0646\u064a"
    else: continue
    wb = load_workbook(path, data_only=True, read_only=True)
    ws = wb[TX]
    rows = []
    for excel_row, values in enumerate(ws.iter_rows(min_row=5, values_only=True), start=5):
        seq = values[0] if values else None
        if not isinstance(seq, (int, float)): continue
        rows.append({
            "sequenceNumber": int(seq), "sourceRowNumber": int(seq) + 1,
            "date": values[1].isoformat() if hasattr(values[1], "isoformat") else None,
            "type": clean(values[2]), "contractNumber": clean(values[3]),
            "partyName": clean(values[4]) or clean(values[5]),
            "enteredName": clean(values[4]), "linkedName": clean(values[5]),
            "sourceEnteredName": clean(values[4]),
            "installmentMonth": clean(values[6]), "amount": decimal_str(values[7]) or "0",
            "sourceAmount": decimal_str(values[7]) or "0", "status": "ACTIVE",
            "auditReason": None,
            "reference": clean(values[8]), "description": clean(values[9]),
            "sourceExcelRow": excel_row,
        })
        current = rows[-1]
        if code == "SAR" and int(seq) == 33:
            current["amount"] = "125"
            current["status"] = "VOIDED"
            current["auditReason"] = "\u062a\u0648\u0631\u064a\u062f \u0645\u062c\u0647\u0648\u0644 \u0627\u0644\u0645\u0635\u062f\u0631 \u0645\u0635\u0641\u0651\u0631 \u0641\u064a \u0627\u0644\u0645\u0635\u062f\u0631 \u0644\u0639\u062f\u0645 \u0648\u062c\u0648\u062f\u0647 \u0641\u0639\u0644\u064a\u0627\u064b \u0641\u064a \u0627\u0644\u0635\u0646\u062f\u0648\u0642"
        if code == "SAR" and int(seq) == 14:
            current["partyName"] = "\u0645\u062d\u0645\u062f \u0635\u0644\u0627\u062d"
            current["enteredName"] = current["partyName"]
            current["linkedName"] = current["partyName"]
            current["status"] = "UNDER_REVIEW"
            current["auditReason"] = "\u062a\u0635\u062d\u064a\u062d \u0627\u0633\u0645 \u0627\u0644\u0645\u0648\u0638\u0641 \u0645\u0646 \u0646\u0635 \u0645\u0642\u062a\u0637\u0639 \u0641\u064a \u0627\u0644\u0645\u0635\u062f\u0631"
        if code == "YER" and int(seq) == 120:
            current["status"] = "PENDING"
            current["auditReason"] = "\u0636\u0645\u0627\u0646 \u0645\u0639\u0644\u0642 \u0644\u062d\u064a\u0646 \u062a\u062d\u062f\u064a\u062f \u0637\u0628\u064a\u0639\u062a\u0647 \u0648\u0627\u0639\u062a\u0645\u0627\u062f\u0647"
    contracts = {}
    for row in rows:
        if row["type"] == SALE and row["contractNumber"]:
            contracts[row["contractNumber"]] = {"contractNumber": row["contractNumber"], "customerName": row["partyName"], "saleAmount": row["amount"]}
    for row in rows:
        c = contracts.get(row["contractNumber"])
        if not c: continue
        a = Decimal(row["amount"])
        if row["type"] == PURCHASE: c["purchaseAmount"] = str(Decimal(c.get("purchaseAmount", "0")) + a)
        if row["type"] == COMM: c["commissionAmount"] = str(Decimal(c.get("commissionAmount", "0")) + a)
    for c in contracts.values():
        c.setdefault("purchaseAmount", "0"); c.setdefault("commissionAmount", "0")
    ledger = {"code": code, "name": name, "sourceFile": os.path.basename(path), "transactions": rows, "contracts": list(contracts.values())}
    out["ledgers"].append(ledger)
    active_in = Decimal(0); active_out = Decimal(0); counts = {}; typetotals = {}
    for row in rows:
        counts[row["type"]] = counts.get(row["type"], 0) + 1
        typetotals[row["type"]] = typetotals.get(row["type"], Decimal(0)) + Decimal(row["amount"])
        a = Decimal(row["amount"])
        if row["sequenceNumber"] == 33 and code == "SAR": continue
        if row["type"] in ["\u0631\u0623\u0633 \u0645\u0627\u0644 - \u0625\u0636\u0627\u0641\u0629", PAYMENT, UNKNOWN, "\u0648\u0627\u0631\u062f \u062a\u0635\u062d\u064a\u062d \u0642\u064a\u062f", "\u0627\u0633\u062a\u0631\u062f\u0627\u062f \u0645\u0646 \u0639\u0645\u064a\u0644"]: active_in += a
        if row["type"] in [PURCHASE, COMM, "\u0645\u0635\u0631\u0648\u0641 \u0639\u0627\u0645", "\u0631\u0623\u0633 \u0645\u0627\u0644 - \u0633\u062d\u0628", "\u0633\u0644\u0641\u0629 \u0645\u0648\u0638\u0641", "\u0635\u0627\u062f\u0631 \u062a\u0635\u062d\u064a\u062d \u0642\u064a\u062f", "\u062a\u0648\u0632\u064a\u0639 \u0623\u0631\u0628\u0627\u062d \u0644\u0644\u0645\u0627\u0644\u0643"]: active_out += a
    print(json.dumps({"currency":code,"transactions":len(rows),"contracts":len(contracts),"firstSeq":rows[0]["sequenceNumber"],"lastSeq":rows[-1]["sequenceNumber"],"cashInRecognized":str(active_in),"cashOutRecognized":str(active_out),"typeCounts":counts,"typeTotals":{k:str(v) for k,v in typetotals.items()},"specials":[r for r in rows if r["sequenceNumber"] in ([14,33,35,83,93] if code=="SAR" else [120])]},ensure_ascii=True))
with open("prisma/source-data.json","w",encoding="utf-8") as f: json.dump(out,f,ensure_ascii=False,indent=2)
