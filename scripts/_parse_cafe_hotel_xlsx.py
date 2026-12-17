"""Parse Café + Hotel sheets from Fiche Technique into JSON."""
import json
import re
from pathlib import Path

import openpyxl

XLSX = r"C:\Users\greyf\Downloads\Fiche Technique Cuisine_Bar.xlsx"
OUT = Path(__file__).resolve().parent / "_cafe_hotel_parsed.json"

JUNK_NAMES = {
    "produit",
    "dose",
    "catégorie",
    "categorie",
    "quantité",
    "quantite",
    "prix",
    "fiche technique",
    "unité",
    "unite",
}


def norm(s):
    if s is None:
        return ""
    return re.sub(r"\s+", " ", str(s)).strip()


def parse_qty(raw):
    """Return (amount, unit). Supports '1 / 30', '2/32', '15 cl', bare numbers."""
    if raw is None:
        return None, ""
    if isinstance(raw, (int, float)):
        return float(raw), "pc"
    s = norm(raw).lower().replace(",", ".")
    if not s:
        return None, ""
    # fraction like 1 / 30 or 2/32
    m_frac = re.match(r"^([0-9]+(?:\.[0-9]+)?)\s*/\s*([0-9]+(?:\.[0-9]+)?)$", s)
    if m_frac:
        a, b = float(m_frac.group(1)), float(m_frac.group(2))
        if b:
            return a / b, "pc"
        return None, s
    m = re.match(
        r"^([0-9]+(?:\.[0-9]+)?)\s*(cl|ml|l|g|kg|pi[eè]ce|pcs?|unit[eé]?|gouttes?|oz|paquet)?\.?$",
        s,
        re.I,
    )
    if m:
        amt = float(m.group(1))
        unit = (m.group(2) or "").lower()
        if unit.startswith("pi") or unit in ("pc", "pcs", "paquet"):
            unit = "pc"
        elif unit.startswith("goutte"):
            unit = "drops"
        elif unit == "g":
            unit = "grams"
        elif not unit:
            unit = "pc"
        return amt, unit
    m2 = re.match(r"^([0-9]+(?:\.[0-9]+)?)$", s)
    if m2:
        return float(m2.group(1)), "pc"
    return None, s


def parse_price(raw):
    s = norm(raw).lower().replace(",", ".").replace("dh", "").strip()
    m = re.search(r"([0-9]+(?:\.[0-9]+)?)", s)
    return float(m.group(1)) if m else None


def is_junk_name(name: str) -> bool:
    return norm(name).lower() in JUNK_NAMES


def parse_cafe(ws):
    recipes = []
    current = None
    for r in range(4, ws.max_row + 1):
        produit = norm(ws.cell(r, 1).value)
        categorie = norm(ws.cell(r, 2).value)
        ingredient = norm(ws.cell(r, 3).value)
        qty_raw = norm(ws.cell(r, 5).value)
        prix = ws.cell(r, 7).value

        if not produit and not ingredient:
            continue
        if is_junk_name(produit):
            continue

        if produit:
            current = {
                "name": produit,
                "category": categorie or "Cafe",
                "kind": "Recipe",
                "price": parse_price(prix),
                "priceRaw": norm(prix),
                "ingredients": [],
                "department": "cafe",
            }
            recipes.append(current)

        if current is None or not ingredient:
            continue
        amt, unit = parse_qty(qty_raw)
        # Single bottle/can: ingredient equals product name → treat as Single
        if (
            not current["ingredients"]
            and norm(ingredient).lower() == norm(current["name"]).lower()
        ):
            current["kind"] = "Single"
        current["ingredients"].append(
            {
                "name": ingredient,
                "amount": amt if amt is not None else 1,
                "unit": unit or "pc",
                "raw": qty_raw,
            }
        )

    # Soft cans / bottles with one self-ingredient → Single
    for rec in recipes:
        if len(rec["ingredients"]) == 1:
            only = rec["ingredients"][0]["name"]
            if norm(only).lower() == norm(rec["name"]).lower() or "canette" in only.lower():
                rec["kind"] = "Single"
        if rec["price"] is None:
            rec["price"] = 0
    return recipes


def parse_hotel(ws):
    """Build kit recipes DEPART / Recouche / VIP + Hygiène singles."""
    kits = {}  # category -> recipe
    hygiene = []
    current_cat = None

    for r in range(2, ws.max_row + 1):
        unit_cell = norm(ws.cell(r, 1).value)
        produit = norm(ws.cell(r, 2).value)
        categorie = norm(ws.cell(r, 3).value)
        qty_raw = ws.cell(r, 4).value

        if is_junk_name(produit) or not produit:
            if categorie and not is_junk_name(categorie):
                current_cat = categorie.strip()
            continue

        if categorie:
            current_cat = categorie.strip()

        cat = (current_cat or "").strip()
        cat_key = re.sub(r"\s+", " ", cat).upper()

        if cat_key.startswith("HYGI"):
            hygiene.append(
                {
                    "name": produit,
                    "category": "Hygiène",
                    "kind": "Single",
                    "price": 0,
                    "priceRaw": "",
                    "unitHint": unit_cell,
                    "ingredients": [
                        {
                            "name": produit,
                            "amount": 1,
                            "unit": "pc",
                            "raw": "1",
                        }
                    ],
                    "department": "hotel",
                }
            )
            continue

        if not cat_key or cat_key in ("CATEGORIE", "CATÉGORIE"):
            continue

        # Kit name = category (DEPART / Recouche / VIP)
        kit_name = cat.strip()
        if kit_name not in kits:
            kits[kit_name] = {
                "name": kit_name,
                "category": kit_name,
                "kind": "Recipe",
                "price": 0,
                "priceRaw": "",
                "ingredients": [],
                "department": "hotel",
            }

        amt, unit = parse_qty(qty_raw)
        if amt is None:
            # keep row but skip zero/unknown
            continue
        # Prefer sheet unit column when qty has no unit
        unit_hint = unit_cell.lower()
        if unit == "pc" and unit_hint.startswith("g"):
            unit = "grams"
        elif unit == "pc" and unit_hint.startswith("l"):
            unit = "ml"  # volumes often given in cl already via parse
        kits[kit_name]["ingredients"].append(
            {
                "name": produit,
                "amount": amt,
                "unit": unit or "pc",
                "raw": norm(qty_raw),
            }
        )

    return list(kits.values()) + hygiene


def main():
    wb = openpyxl.load_workbook(XLSX, data_only=True)
    cafe = parse_cafe(wb["Café"])
    hotel = parse_hotel(wb["Hotel "])
    summary = {
        "cafe": len(cafe),
        "hotel": len(hotel),
        "cafeNames": [r["name"] for r in cafe],
        "hotelNames": [r["name"] for r in hotel],
        "hotelKits": {
            r["name"]: len(r["ingredients"]) for r in hotel if r["kind"] == "Recipe"
        },
    }
    OUT.write_text(
        json.dumps({"summary": summary, "cafe": cafe, "hotel": hotel}, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
