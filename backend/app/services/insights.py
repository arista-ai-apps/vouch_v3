"""Rule-based compliance intelligence & analytics (SV-CIE modules 7 & 8).

Everything here is computed on demand from the extracted invoice / bill-of-sale
tables, so no schema changes or migrations are required. All results are
*indicators for CA review*, not final determinations.
"""
import re
import statistics
from collections import defaultdict
from datetime import datetime
from typing import Dict, List, Optional

from sqlalchemy.orm import Session

from ..models import models

# ── Tunable thresholds ──────────────────────────────────────────────────────
EWAY_THRESHOLD = 50_000.0            # consignment value above which e-way bill is generally required
TDS_194Q_THRESHOLD = 50_00_000.0     # ₹50 lakh purchases from one resident seller in a FY
TDS_194Q_RATE = 0.001                # 0.1% on the excess
PRICE_DEVIATION = 0.25               # unit price >25% away from the median of the same vendor+item
HIGH_VALUE_THRESHOLD = 5_00_000.0    # single large-value transaction alert

# ── Item category classification ────────────────────────────────────────────
# (category, is_service, keywords). First match wins, so order matters.
CATEGORY_RULES = [
    ("Motor Vehicles", False, ["motor car", "car ", "vehicle", "suv", "sedan", "two wheeler", "motorcycle", "scooter", "automobile"]),
    ("Food & Beverages", False, ["food", "beverage", "catering", "restaurant", "meal", "snack", "coffee", "tea ", "canteen", "lunch", "dinner"]),
    ("Travel & Accommodation", True, ["hotel", "lodging", "accommodation", "air ticket", "airfare", "flight", "taxi", "cab ", "travel", "tour"]),
    ("Rent", True, ["rent", "lease rental", "leasing of premises", "office space"]),
    ("Professional & Consulting", True, ["consult", "professional", "legal", "advisory", "audit fee", "audit fees", "cfo", "accounting", "retainer"]),
    ("Contractor / Works Contract", True, ["construction", "civil work", "works contract", "contract work", "labour", "manpower", "housekeeping", "security service", "installation", "repair", "maintenance service", "amc"]),
    ("Transport & Logistics", True, ["freight", "transport", "logistics", "courier", "cartage", "goods transport", "gta"]),
    ("IT & Software", True, ["software", "saas", "licence", "license", "subscription", "cloud", "hosting", "web development", "it service", "domain"]),
    ("Marketing & Advertising", True, ["advertis", "marketing", "promotion", "branding", "sponsorship"]),
    ("Utilities & Telecom", True, ["electricity", "telephone", "internet", "broadband", "telecom", "mobile bill", "water charges"]),
    ("Insurance & Financial", True, ["insurance", "premium", "bank charges", "processing fee", "interest"]),
    ("Electronics & IT Hardware", False, ["laptop", "computer", "server", "printer", "monitor", "mobile phone", "router", "electronic", "cctv", "switch"]),
    ("Capital Goods / Machinery", False, ["machine", "machinery", "equipment", "plant", "rack", "furnace", "compressor", "generator", "tool", "lathe", "press"]),
    ("Furniture & Fixtures", False, ["furniture", "chair", "table", "desk", "cabinet", "shelf", "shelving"]),
    ("Raw Materials & Components", False, ["steel", "iron", "aluminium", "copper", "raw material", "component", "sheet", "plate", "pipe", "wire", "fastener", "bolt", "nut", "chemical", "resin", "plastic", "fabric", "yarn", "cement"]),
    ("Office Supplies & Stationery", False, ["stationery", "paper", "pen", "printing", "toner", "cartridge", "office supplies", "notebook"]),
    ("Gifts & Personal", False, ["gift", "personal", "hamper", "jewel", "cosmetic", "garment", "clothing", "perfume"]),
]

# Section 17(5) blocked-credit style keyword families → (reason)
ITC_BLOCKED = {
    "Motor Vehicles": "Motor vehicles are generally blocked under Sec 17(5)(a) unless used for specified business purposes (e.g. further supply, transport, training).",
    "Food & Beverages": "Food, beverages and outdoor catering are blocked under Sec 17(5)(b) unless provided as a mandatory/taxable outward service.",
    "Gifts & Personal": "Personal consumption or gifts are not eligible for ITC (Sec 17(5)(h) / Sec 16(1)).",
}
ITC_REVIEW_KEYWORDS = [
    (["club", "membership", "gym", "health", "fitness", "beauty", "cosmetic surgery", "spa"], "Club membership / health & fitness services are blocked under Sec 17(5)(b)(iii)."),
    (["rent a cab", "rent-a-cab", "cab hire", "taxi"], "Rent-a-cab / passenger transport is generally blocked unless it is used for outward taxable service of the same kind."),
    (["construction", "civil work", "works contract", "immovable property", "building"], "Works contract / construction of immovable property is blocked under Sec 17(5)(c)/(d) (plant & machinery excluded)."),
    (["life insurance", "health insurance", "insurance"], "Insurance on employees/vehicles may be blocked; confirm nature of cover (Sec 17(5)(b))."),
    (["travel", "leave travel", "home travel", "tour", "air ticket"], "Travel benefits for employees are blocked under Sec 17(5)(b)(iii)."),
    (["hotel", "lodging", "accommodation"], "Hotel/accommodation expenses may be non-business use; confirm business purpose."),
]

# TDS sections for services: (label, keywords/categories, threshold, rate)
SERVICE_TDS = {
    "Contractor / Works Contract": ("194C", 1_00_000.0, 0.02, "Contractor payment (aggregate > ₹1,00,000 in FY, or single > ₹30,000)"),
    "Transport & Logistics": ("194C", 1_00_000.0, 0.01, "Transport contractor payment (aggregate > ₹1,00,000 in FY, or single > ₹30,000)"),
    "Professional & Consulting": ("194J", 50_000.0, 0.10, "Professional / technical fees (> ₹50,000 in FY)"),
    "IT & Software": ("194J", 50_000.0, 0.02, "Technical services / software (> ₹50,000 in FY; 2% for technical)"),
    "Rent": ("194I", 6_00_000.0, 0.10, "Rent (> ₹6,00,000 in FY)"),
    "Marketing & Advertising": ("194C", 1_00_000.0, 0.02, "Advertising contract (aggregate > ₹1,00,000 in FY)"),
}


# ── Helpers ─────────────────────────────────────────────────────────────────
def _norm_inv(s: Optional[str]) -> str:
    return re.sub(r"[^A-Z0-9]", "", (s or "").upper())


def _vendor_key(inv) -> str:
    g = (inv.vendor_gstin or "").strip().upper()
    return g if g else re.sub(r"[^A-Z0-9]", "", (inv.vendor_name or "").upper()) or "UNKNOWN"


def _fy_label(d: Optional[datetime]) -> str:
    if not d:
        return "Unknown"
    start = d.year if d.month >= 4 else d.year - 1
    return f"FY {start}-{str(start + 1)[-2:]}"


def classify_item(description: str, hsn: Optional[str] = None) -> Dict:
    text = f" {(description or '').lower()} "
    for cat, is_service, kws in CATEGORY_RULES:
        if any(k in text for k in kws):
            return {"category": cat, "is_service": is_service}
    h = re.sub(r"\D", "", hsn or "")
    if h.startswith("99"):
        return {"category": "Other Services", "is_service": True}
    if h.startswith("87"):
        return {"category": "Motor Vehicles", "is_service": False}
    if h.startswith(("84", "85")):
        return {"category": "Capital Goods / Machinery", "is_service": False}
    if h.startswith(("72", "73", "74", "76", "39", "40")):
        return {"category": "Raw Materials & Components", "is_service": False}
    return {"category": "Other Goods", "is_service": False}


def _invoice_text(inv) -> str:
    parts = [inv.description_of_goods or ""]
    parts += [(i.description or "") for i in (inv.items or [])]
    return " ".join(parts)


def _load_invoices(db: Session, engagement_id: int):
    rows = (
        db.query(models.ExtractedInvoice, models.UploadedFile)
        .join(models.UploadedFile, models.ExtractedInvoice.file_id == models.UploadedFile.id)
        .filter(models.UploadedFile.engagement_id == engagement_id)
        .all()
    )
    return rows


# ── Compliance engine ───────────────────────────────────────────────────────
def compute_compliance(db: Session, engagement_id: int) -> Dict:
    rows = _load_invoices(db, engagement_id)

    # duplicate detection groups
    by_number: Dict[tuple, list] = defaultdict(list)
    by_signature: Dict[tuple, list] = defaultdict(list)
    for inv, _f in rows:
        n = _norm_inv(inv.invoice_number)
        if n:
            by_number[(_vendor_key(inv), n)].append(inv.id)
        if inv.invoice_date and inv.total_value:
            by_signature[(_vendor_key(inv), inv.invoice_date.date(), round(inv.total_value, 2))].append(inv.id)

    dup_ids: Dict[int, str] = {}
    for (_v, num), ids in by_number.items():
        if len(ids) > 1:
            for i in ids:
                dup_ids[i] = f"Same vendor and invoice number ({num}) appears {len(ids)} times."
    for _sig, ids in by_signature.items():
        if len(ids) > 1:
            for i in ids:
                dup_ids.setdefault(i, "Same vendor, date and amount appears on multiple invoices (different numbers).")

    # price outliers: same vendor + similar item description
    price_points = defaultdict(list)  # (vendor, item) -> [(invoice_id, unit_price)]
    qty_points = defaultdict(list)
    for inv, _f in rows:
        for it in inv.items or []:
            key = (_vendor_key(inv), re.sub(r"\s+", " ", (it.description or "").lower().strip())[:40])
            if not key[1]:
                continue
            if it.unit_price:
                price_points[key].append((inv.id, it.unit_price))
            if it.quantity:
                qty_points[key].append((inv.id, it.quantity))
    anomalies: Dict[int, List[str]] = defaultdict(list)
    for (vendor, item), pts in price_points.items():
        if len(pts) < 2:
            continue
        for inv_id, price in pts:
            others = [p for i, p in pts if i != inv_id]
            med = statistics.median(others)
            if med > 0 and abs(price - med) / med > PRICE_DEVIATION:
                anomalies[inv_id].append(
                    f"Unit price ₹{price:,.2f} for '{item}' deviates {abs(price - med) / med * 100:.0f}% from the usual ₹{med:,.2f}."
                )
    for (vendor, item), pts in qty_points.items():
        if len(pts) < 3:
            continue
        for inv_id, q in pts:
            others = [p for i, p in pts if i != inv_id]
            med = statistics.median(others)
            if med > 0 and q > med * 3:
                anomalies[inv_id].append(f"Quantity {q:g} for '{item}' is over 3× the usual {med:g}.")

    out = []
    for inv, f in rows:
        text = _invoice_text(inv)
        cls = classify_item(text, inv.hsn_code)
        category, is_service = cls["category"], cls["is_service"]
        total = inv.total_value or 0.0

        # ITC eligibility
        itc_status, itc_reason = "ELIGIBLE", ""
        if category in ITC_BLOCKED:
            itc_status, itc_reason = "INELIGIBLE_REVIEW", ITC_BLOCKED[category]
        else:
            tl = f" {text.lower()} "
            for kws, reason in ITC_REVIEW_KEYWORDS:
                if any(k in tl for k in kws):
                    itc_status, itc_reason = "REVIEW", reason
                    break
        gst_amt = (inv.cgst or 0) + (inv.sgst or 0) + (inv.igst or 0)
        if gst_amt == 0 and itc_status == "ELIGIBLE":
            itc_status, itc_reason = "NO_ITC", "No GST charged on this invoice (exempt / nil-rated / unregistered) — no ITC available."

        # E-way bill
        has_eway = bool((inv.eway_bill_no or "").strip())
        eway_required = (not is_service) and total > EWAY_THRESHOLD
        if eway_required and not has_eway:
            eway_status = "MISSING"
        elif eway_required:
            eway_status = "PRESENT"
        elif has_eway:
            eway_status = "PRESENT"
        else:
            eway_status = "NOT_REQUIRED"

        flags = []
        if itc_status in ("INELIGIBLE_REVIEW", "REVIEW"):
            flags.append("ITC")
        if eway_status == "MISSING":
            flags.append("EWAY")
        if inv.id in dup_ids:
            flags.append("DUPLICATE")
        if anomalies.get(inv.id):
            flags.append("ANOMALY")
        if total > HIGH_VALUE_THRESHOLD:
            flags.append("HIGH_VALUE")

        out.append({
            "invoice_id": inv.id,
            "file_id": f.id,
            "filename": f.filename,
            "invoice_number": inv.invoice_number,
            "invoice_date": inv.invoice_date.isoformat() if inv.invoice_date else None,
            "vendor_name": inv.vendor_name,
            "vendor_gstin": inv.vendor_gstin,
            "description": inv.description_of_goods,
            "hsn_code": inv.hsn_code,
            "total_value": round(total, 2),
            "gst_amount": round(gst_amt, 2),
            "category": category,
            "is_service": is_service,
            "itc_status": itc_status,
            "itc_reason": itc_reason,
            "eway_status": eway_status,
            "eway_required_reason": (
                f"Goods consignment of ₹{total:,.0f} exceeds ₹{EWAY_THRESHOLD:,.0f}." if eway_required else ""
            ),
            "eway_bill_no": inv.eway_bill_no,
            "duplicate_reason": dup_ids.get(inv.id, ""),
            "anomalies": anomalies.get(inv.id, []),
            "flags": flags,
        })

    # ── TDS intelligence: aggregate by vendor + FY ──────────────────────────
    agg = defaultdict(lambda: {"total": 0.0, "taxable": 0.0, "count": 0, "single_max": 0.0, "cats": defaultdict(float), "name": "", "gstin": ""})
    for inv, _f in rows:
        cls = classify_item(_invoice_text(inv), inv.hsn_code)
        key = (_vendor_key(inv), _fy_label(inv.invoice_date))
        a = agg[key]
        base = inv.taxable_value if inv.taxable_value is not None else (inv.total_value or 0.0)
        a["total"] += inv.total_value or 0.0
        a["taxable"] += base
        a["count"] += 1
        a["single_max"] = max(a["single_max"], base)
        a["cats"][(cls["category"], cls["is_service"])] += base
        a["name"] = a["name"] or inv.vendor_name or "Unknown"
        a["gstin"] = a["gstin"] or inv.vendor_gstin or ""

    tds = []
    for (vkey, fy), a in agg.items():
        goods_value = sum(v for (c, s), v in a["cats"].items() if not s)
        # 194Q on goods
        if goods_value > TDS_194Q_THRESHOLD:
            excess = goods_value - TDS_194Q_THRESHOLD
            tds.append({
                "vendor_name": a["name"], "vendor_gstin": a["gstin"], "fy": fy, "section": "194Q",
                "basis": "Purchase of goods from a resident seller exceeding ₹50 lakh in the FY (applies if buyer turnover > ₹10 crore in the preceding FY).",
                "aggregate_value": round(goods_value, 2), "threshold": TDS_194Q_THRESHOLD,
                "indicative_tds": round(excess * TDS_194Q_RATE, 2), "invoices": a["count"], "status": "CHECK_DEDUCTION",
            })
        elif goods_value > 0.8 * TDS_194Q_THRESHOLD:
            tds.append({
                "vendor_name": a["name"], "vendor_gstin": a["gstin"], "fy": fy, "section": "194Q",
                "basis": "Approaching the ₹50 lakh threshold for Section 194Q — monitor.",
                "aggregate_value": round(goods_value, 2), "threshold": TDS_194Q_THRESHOLD,
                "indicative_tds": 0.0, "invoices": a["count"], "status": "WATCH",
            })
        # service sections
        svc_by_section: Dict[str, dict] = {}
        for (c, s), v in a["cats"].items():
            if s and c in SERVICE_TDS:
                sec, thr, rate, basis = SERVICE_TDS[c]
                d = svc_by_section.setdefault(sec, {"value": 0.0, "thr": thr, "rate": rate, "basis": basis})
                d["value"] += v
        for sec, d in svc_by_section.items():
            single_hit = sec == "194C" and a["single_max"] > 30_000
            if d["value"] > d["thr"] or single_hit:
                tds.append({
                    "vendor_name": a["name"], "vendor_gstin": a["gstin"], "fy": fy, "section": sec,
                    "basis": d["basis"], "aggregate_value": round(d["value"], 2), "threshold": d["thr"],
                    "indicative_tds": round(d["value"] * d["rate"], 2), "invoices": a["count"], "status": "CHECK_DEDUCTION",
                })
    tds.sort(key=lambda r: (r["status"] != "CHECK_DEDUCTION", -r["aggregate_value"]))

    duplicates = [r for r in out if "DUPLICATE" in r["flags"]]
    summary = {
        "total_invoices": len(out),
        "itc_flagged": sum(1 for r in out if r["itc_status"] in ("INELIGIBLE_REVIEW", "REVIEW")),
        "itc_at_risk_amount": round(sum(r["gst_amount"] for r in out if r["itc_status"] in ("INELIGIBLE_REVIEW", "REVIEW")), 2),
        "eway_missing": sum(1 for r in out if r["eway_status"] == "MISSING"),
        "duplicates": len(duplicates),
        "anomalies": sum(1 for r in out if r["anomalies"]),
        "high_value": sum(1 for r in out if "HIGH_VALUE" in r["flags"]),
        "tds_flags": sum(1 for t in tds if t["status"] == "CHECK_DEDUCTION"),
        "categories": _category_totals(out),
    }
    return {"summary": summary, "invoices": out, "tds": tds, "thresholds": {
        "eway": EWAY_THRESHOLD, "tds_194q": TDS_194Q_THRESHOLD, "high_value": HIGH_VALUE_THRESHOLD,
        "price_deviation_pct": PRICE_DEVIATION * 100,
    }}


def _category_totals(rows: List[dict]) -> List[dict]:
    agg = defaultdict(lambda: {"count": 0, "value": 0.0})
    for r in rows:
        agg[r["category"]]["count"] += 1
        agg[r["category"]]["value"] += r["total_value"]
    return sorted(
        [{"category": c, "count": v["count"], "value": round(v["value"], 2)} for c, v in agg.items()],
        key=lambda x: -x["value"],
    )


# ── Trends ──────────────────────────────────────────────────────────────────
def _month_key(d: Optional[datetime]) -> Optional[str]:
    return d.strftime("%Y-%m") if d else None


def compute_trends(db: Session, engagement_id: int) -> Dict:
    months: Dict[str, dict] = defaultdict(lambda: {
        "purchase_count": 0, "purchase_taxable": 0.0, "purchase_total": 0.0, "input_gst": 0.0,
        "sales_count": 0, "sales_taxable": 0.0, "sales_total": 0.0, "output_gst": 0.0,
    })
    undated_purchases = undated_sales = 0

    for inv, _f in _load_invoices(db, engagement_id):
        k = _month_key(inv.invoice_date)
        if not k:
            undated_purchases += 1
            continue
        m = months[k]
        m["purchase_count"] += 1
        m["purchase_taxable"] += inv.taxable_value or 0.0
        m["purchase_total"] += inv.total_value or 0.0
        m["input_gst"] += (inv.cgst or 0) + (inv.sgst or 0) + (inv.igst or 0)

    bos = (
        db.query(models.ExtractedBillOfSale, models.BillOfSaleFile)
        .join(models.BillOfSaleFile, models.ExtractedBillOfSale.file_id == models.BillOfSaleFile.id)
        .filter(models.BillOfSaleFile.engagement_id == engagement_id)
        .all()
    )
    for b, _f in bos:
        k = _month_key(b.sale_date)
        if not k:
            undated_sales += 1
            continue
        m = months[k]
        m["sales_count"] += 1
        m["sales_taxable"] += b.taxable_value or 0.0
        m["sales_total"] += b.total_value or 0.0
        m["output_gst"] += (b.cgst or 0) + (b.sgst or 0) + (b.igst or 0)

    series = []
    prev_p = prev_s = None
    for k in sorted(months):
        m = months[k]
        label = datetime.strptime(k, "%Y-%m").strftime("%b %Y")
        row = {"month": k, "label": label, **{a: round(b, 2) if isinstance(b, float) else b for a, b in m.items()}}
        row["net_gst_payable"] = round(m["output_gst"] - m["input_gst"], 2)
        row["purchase_mom_pct"] = round((m["purchase_total"] - prev_p) / prev_p * 100, 1) if prev_p else None
        row["sales_mom_pct"] = round((m["sales_total"] - prev_s) / prev_s * 100, 1) if prev_s else None
        prev_p, prev_s = m["purchase_total"], m["sales_total"]
        series.append(row)

    tp = sum(m["purchase_total"] for m in months.values())
    ts = sum(m["sales_total"] for m in months.values())
    return {
        "months": series,
        "totals": {
            "purchase_total": round(tp, 2), "sales_total": round(ts, 2),
            "input_gst": round(sum(m["input_gst"] for m in months.values()), 2),
            "output_gst": round(sum(m["output_gst"] for m in months.values()), 2),
        },
        "undated": {"purchases": undated_purchases, "sales": undated_sales},
    }
