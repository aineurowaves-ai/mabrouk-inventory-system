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
| React UI + `workflow.js` | Softr-style field writes (Cart status, Writeoff, Manual update, Sales Status, Get from main WH, …) |
| Airtable Automations | Logs, stock rollups/side-effects, BOM consumption after sales, etc. |

Express **does not** create Logs_* / BOM cart lines when Automations are ON — avoids double processing.

Make.com webhooks are not called from this app.

## Workflow endpoints

See `/api/logic-summary` and `server/workflow.js`.

## Automations API

Public Meta Automations endpoint still returns 403 for PATs — use screenshots / the Airtable UI URL for automation structure when refining parity.
