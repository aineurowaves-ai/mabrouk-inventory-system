"""Parse Bar Sub receipes + Bar receipes (3 layout sections) into structured JSON."""
import json
import re
from collections import Counter
from pathlib import Path

import openpyxl

XLSX = r"C:\Users\greyf\Downloads\Fiche Technique Cuisine_Bar.xlsx"
OUT = Path(__file__).resolve().parent / "_bar_parsed.json"

JUNK_NAMES = {
    "produit",
    "dose",
    "catégorie",
    "categorie",
    "quantité",
    "quantite",
    "prix",
    "fiche technique",
}


def norm(s):
    if s is None:
        return ""
    return re.sub(r"\s+", " ", str(s)).strip()


def parse_qty(raw):
    s = norm(raw).lower().replace(",", ".")
    if not s:
        return None, ""
    m = re.match(
        r"^([0-9]+(?:\.[0-9]+)?)\s*(cl|ml|l|g|kg|pi[eè]ce|pcs?|unit[eé]?|gouttes?|oz)?\.?$",
        s,
        re.I,
    )
    if m:
        amt = float(m.group(1))
        unit = (m.group(2) or "").lower()
        if unit.startswith("pi") or unit in ("pc", "pcs"):
            unit = "pc"
        elif unit.startswith("goutte"):
            unit = "drops"
        elif unit == "g":
            unit = "grams"
        return amt, unit
    m2 = re.match(r"^([0-9]+(?:\.[0-9]+)?)$", s)
    if m2:
        return float(m2.group(1)), ""
    return None, s


def parse_price(raw):
    s = norm(raw).lower().replace(",", ".").replace("dh", "").strip()
    m = re.search(r"([0-9]+(?:\.[0-9]+)?)", s)
    return float(m.group(1)) if m else None


def is_junk_name(name: str) -> bool:
    return norm(name).lower() in JUNK_NAMES


def parse_sub_recipes(ws):
    subs = []
    current = None
    for r in range(3, ws.max_row + 1):
        name = norm(ws.cell(r, 1).value)
        yield_raw = norm(ws.cell(r, 2).value)
        ing = norm(ws.cell(r, 3).value)
        qty_raw = norm(ws.cell(r, 5).value)
        if not name and not ing:
            continue
        if name:
            yield_amt, yield_unit = parse_qty(yield_raw)
            if yield_unit == "cl":
                # keep cl for sub-recipe yield display; store as portion sell unit later
                pass
            current = {
                "name": name,
                "yieldAmount": yield_amt,
                "yieldUnit": yield_unit or "cl",
                "yieldRaw": yield_raw,
                "ingredients": [],
            }
            subs.append(current)
        if current is None or not ing:
            continue
        amt, unit = parse_qty(qty_raw)
        current["ingredients"].append(
            {"name": ing, "amount": amt, "unit": unit, "raw": qty_raw}
        )
    return subs


def parse_section_single_transforme(ws, start, end):
    """Rows with C=Single X / D=Transformé X, E=ing, F=qty, G=price."""
    recipes = []
    current = None
    for r in range(start, end):
        produit = norm(ws.cell(r, 1).value)
        categorie = norm(ws.cell(r, 2).value)
        single = norm(ws.cell(r, 3).value).upper()
        transforme = norm(ws.cell(r, 4).value).upper()
        ingredient = norm(ws.cell(r, 5).value)
        qty_raw = norm(ws.cell(r, 6).value)
        prix = ws.cell(r, 7).value

        if not produit and not ingredient:
            continue
        if is_junk_name(produit):
            continue

        if produit:
            kind = "Recipe" if transforme == "X" else "Single"
            current = {
                "name": produit,
                "category": categorie or "BAR",
                "kind": kind,
                "price": parse_price(prix),
                "priceRaw": norm(prix),
                "ingredients": [],
                "section": "single-transforme",
            }
            recipes.append(current)

        if current is None:
            continue
        if ingredient:
            amt, unit = parse_qty(qty_raw)
            current["ingredients"].append(
                {"name": ingredient, "amount": amt, "unit": unit or "pc", "raw": qty_raw}
            )
        elif produit and qty_raw and not current["ingredients"]:
            amt, unit = parse_qty(qty_raw)
            current["ingredients"].append(
                {
                    "name": produit,
                    "amount": amt if amt is not None else 1,
                    "unit": unit or "pc",
                    "raw": qty_raw,
                }
            )
    return recipes


def parse_section_composition(ws, start, end):
    """Rows with C=ingredient, E=qty, G=price (cocktails / doses)."""
    recipes = []
    current = None
    for r in range(start, end):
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
                "category": categorie or "BAR",
                "kind": "Recipe",
                "price": parse_price(prix),
                "priceRaw": norm(prix),
                "ingredients": [],
                "section": "composition",
            }
            recipes.append(current)

        if current is None or not ingredient:
            continue
        amt, unit = parse_qty(qty_raw)
        current["ingredients"].append(
            {"name": ingredient, "amount": amt, "unit": unit, "raw": qty_raw}
        )
    return recipes


def main():
    wb = openpyxl.load_workbook(XLSX, data_only=True)
    ws = wb["Bar receipes"]
    subs = parse_sub_recipes(wb["Bar Sub receipes"])

    # Section boundaries from headers
    # R4 header single/transforme → data from R5 until R67
    # R67 composition header → data R68 until R145
    # R145 dose header → data R146+
    recipes = []
    recipes += parse_section_single_transforme(ws, 5, 67)
    recipes += parse_section_composition(ws, 68, 145)
    recipes += parse_section_composition(ws, 146, ws.max_row + 1)

    # Doses with a single spirit line are effectively Single sellables
    for r in recipes:
        if r["section"] == "composition" and len(r["ingredients"]) == 1:
            # spirit dose / soft bottle pour
            if "dose" in r["name"].lower() or r["category"].upper().startswith("BAR -SPIR"):
                r["kind"] = "Single"

    kinds = Counter(r["kind"] for r in recipes)
    cats = Counter(r["category"] for r in recipes)
    mojito = next((r for r in recipes if r["name"] == "Mojito"), None)

    summary = {
        "subRecipes": len(subs),
        "recipes": len(recipes),
        "kinds": dict(kinds),
        "categories": dict(cats),
        "mojito": mojito,
        "emptyBom": [r["name"] for r in recipes if not r["ingredients"]],
        "noPrice": [r["name"] for r in recipes if r["price"] is None],
    }
    OUT.write_text(
        json.dumps({"summary": summary, "subRecipes": subs, "recipes": recipes}, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
