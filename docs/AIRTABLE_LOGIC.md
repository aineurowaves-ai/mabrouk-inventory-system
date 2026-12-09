# Airtable ↔ Mabrouk

## Active connection

| | |
|--|--|
| Base | **Automations copy** `appBSSw0v1KidldJu` |
| Writes | `AIRTABLE_READ_ONLY=false` |
| Automations | **ON** (`AIRTABLE_AUTOMATIONS=true`) |
| Softr live / old copies | not used by this app |

## How logic is split (`AIRTABLE_AUTOMATIONS=true`)

| Layer | Responsibility |
|-------|----------------|
| React UI + `workflow.js` | Softr-style field writes (Cart status, Writeoff, Manual update, Sales Status, …) |
| Airtable Automations | Writeoff / Manual update / shop Order Received / sales BOM side-effects |
| **WH Requests Accept/Move** | **App-side** (always): create `Logs_General` + dept `Logs_*` (Inventory/Amount are rollups) |

Express **does not** create Logs_* / BOM cart lines for Writeoff/Sales when Automations are ON — avoids double processing.

### Dept request Accept → stock (warehouse accounting)

UI: Requests → **Accept order** / Confirm issue → `fulfillWhRequests` → `acceptAll` / `moveToRequester`.

**Important:** `All_goods.Inventory` and dept `Amount` / `Amount In Bar` are **rollups** over log tables. Patching them directly does nothing (or fails). Stock only moves when log rows are created.

| What the app writes | Notes |
|---------------------|--------|
| Cart `Order from MW` = `Move to requester WH`, checkbox `Move to requester WH` | Leaves Active; appears in **Request history** |
| Cart `Amount` = issued qty (when adjusted) | |
| `Logs_General` Reason `Moved to {Dept}`, Amount change −issued (clamped so Inventory ≥ 0) | Drives Main WH stock |
| Kitchen/Bar/… row linked to goods (create if missing) | Do **not** write `Amount` |
| `Logs_{Dept}` field `{Dept} ID` → that stock row, `Movement_type` = `From main warehouse`, `Amount` = +issued | Drives dept stock + Logs pages |

Dept **Receive** (`receiveFromWh`) only sets status `Received from main WH (confirmed)` — it does **not** re-apply stock or `Get from main WH` (would double-count after Accept).

Make.com webhooks are not called from this app.

## Shop order Received → Main Warehouse stock

UI path: Active Orders → **Received** / **Confirm received** → `OrdersPage.receiveGroup` → `InventoryContext.setOrderStatus` → `POST /api/workflow/order-status` → `workflow.setOrderStatus`.

| What the app writes (Order table) | What the app does **not** write |
|-----------------------------------|----------------------------------|
| `Status` = `Received` | Goods / All_goods `Inventory` (Main Warehouse qty) |
| `Amount` = received qty (per line; equals ordered unless user corrected shortfall) | Direct stock increments |

Stock for Main Warehouse is expected to come from **Airtable Automations** reacting to that Status (+ Amount) change — same pattern as `Writeoff` / `Manual update` trigger fields (app never patches `Inventory` itself).

- History: `Status=Received` is a closed status (`isHistoryShopStatus`) → order leaves Active Orders and appears in Order history.
- Do **not** also increment `Inventory` in Express while Automations are ON — that would double-count.
- Verify in Airtable UI that an automation exists: when Order `Status` becomes `Received`, add linked Product’s `Amount` into All_goods `Inventory`.

## Workflow endpoints

See `/api/logic-summary` and `server/workflow.js`.

## Automations API

Public Meta Automations endpoint still returns 403 for PATs — use screenshots / the Airtable UI URL for automation structure when refining parity.
