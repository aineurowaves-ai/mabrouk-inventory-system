# Mabrouk Inventory System

Hotel inventory app replacing Softr + Airtable UI. Role-based workspaces — each of the 10 users only sees their own tabs.

## Run

```bash
npm install
npm run dev
```

Open the local URL shown in the terminal. Pick a role on the login screen (no passwords yet).

## Roles & tabs

| Role | Tabs |
|------|------|
| Warehouse | Requests, Warehouse shopping, Active orders, Order history (shop), Main Warehouse |
| Manager | Requests, Manager shopping, Active orders (shop), Order history (shop), Main Warehouse, Statistics, Recipe, Inventory movements |
| Stock Control | Requests, shop orders, Main Warehouse, Statistics, movements, all department stock tables |
| Kitchen / Bar | Sales input, catalogue, Cart, Active orders, Stock, Logs |
| Hotel / Office / Cafe / Spa | Catalogue, Cart, Active orders, Stock, Logs |
| Courier | Requests, Active orders |

## Flow (MVP)

1. Departments order from **Main Warehouse** via catalogue → cart → internal request  
2. Warehouse / Manager / Stock Control process **Requests**  
3. **Courier** delivers internal orders and runs **external shopping**  
4. Each department keeps its own **stock table** and **logs**

Demo data is in-memory/mock for now. Airtable sync and passwords come later.
