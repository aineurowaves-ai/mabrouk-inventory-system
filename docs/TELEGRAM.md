# Telegram order alerts

One bot posts into **one group chat**. Manager, courier, and anyone else in the group see new orders without opening the app.

## What triggers a message

| Event | Source in app | Telegram (FR) |
|-------|---------------|----------------|
| External shop order submitted | Shopping → Submit order | Commande magasin (livrer à l’entrepôt principal) — Commandé par: Manager / Entrepôt / Contrôle de stock |
| Department order to Main WH | Food grid / Cart → Order from WH | Commande de Cuisine (livrer à Cuisine) — Utilisateur: Cuisine (same for Bar, Café, …) |

If Telegram is off or misconfigured, Airtable writes still succeed; the API only logs a warning.

## One-time setup

1. Open [@BotFather](https://t.me/BotFather) → `/newbot` → copy the **bot token**.
2. Create a Telegram group (e.g. `Mabrouk Orders`), add the bot, allow it to send messages.
3. Get the group **chat id** (usually starts with `-100…`):
   - Send any message in the group, then open  
     `https://api.telegram.org/bot<TOKEN>/getUpdates`  
     and find `chat.id` under the group message; or  
   - Temporarily log `getUpdates` from a small script.
4. In project `.env` (never commit secrets):

```env
TELEGRAM_ENABLED=true
TELEGRAM_BOT_TOKEN=123456:ABC...
TELEGRAM_CHAT_ID=-1001234567890
```

5. Restart the API (`npm run dev:api` or full `npm run dev`).

Keys are documented (empty) in `.env.example`. On Railway / production, set the same three variables on the API service.

## Code

- [`server/telegram.js`](../server/telegram.js) — `notifyShopOrder` / `notifyWhRequest`
- Hooks after successful Airtable writes in [`server/workflow.js`](../server/workflow.js): `createShopOrder`, `createShopOrders`, `orderFromWh`
