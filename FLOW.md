# Fixerr × Retell — End-to-end call flow

## Flow diagram

```
Inbound/Outbound call
        │
        ▼
┌───────────────────┐
│ 1. Greet caller   │
└─────────┬─────────┘
          ▼
┌───────────────────────────────────────────┐
│ 2. caller_lookup({ phoneNumber })         │  MID-CALL
│    POST fixerr.io/api/voice/lookup        │
└─────────┬─────────────────────────────────┘
          ▼
    matched?
    ┌─────┴─────┐
   yes          no
    │            │
    ▼            ▼
 Confirm      Ask address
 property     + role manually
 + role       (TENANT/OWNER/TRADIE)
    │            │
    └─────┬──────┘
          ▼
┌───────────────────┐
│ 3. Ask issue      │
│ 4. Category       │
│ 5. Urgency        │
│ 6. Name (opt)     │
└─────────┬─────────┘
          ▼
┌───────────────────────────────────────────┐
│ 7. create_ticket({ ... })                 │  MID-CALL
│    POST fixerr.io/api/voice/tickets       │
└─────────┬─────────────────────────────────┘
          ▼
┌───────────────────┐
│ 8. Read ticket    │
│    reference      │
└─────────┬─────────┘
          ▼
┌───────────────────┐
│ 9. Anything else? │
└─────────┬─────────┘
          ▼
┌───────────────────┐
│ 10. Thank you     │
│     end_call      │
└───────────────────┘
          │
          ▼ (optional)
┌───────────────────────────────────────────┐
│ call_analyzed webhook                     │  END-OF-CALL
│ POST fixerr.io/api/voice/webhook          │
└───────────────────────────────────────────┘
```

## Step-by-step (what agent says)

| Step | Agent | Backend |
|------|-------|---------|
| 1 | "Hi, thanks for calling Fixerr..." | — |
| 2 | (calls lookup silently or "Let me pull up your details") | `caller_lookup` |
| 3 | "Are you calling about 46 Glenn Ave?" + role if TENANT | returns `responseText`, `roles`, `properties` |
| 4 | "What's the maintenance issue?" | — |
| 5 | Confirms category | — |
| 6 | Confirms urgency | — |
| 7 | "I'm logging that now..." | `create_ticket` |
| 8 | "Your reference is TKT-12345..." | returns `responseText`, `ticketId` |
| 9 | "Anything else?" | — |
| 10 | "Thanks for calling Fixerr, goodbye" | `end_call` |

## API contracts

### caller_lookup (live)

```
POST https://fixerr.io/api/voice/lookup
{ "phoneNumber": "+61412345678" }
```

```json
{
  "responseText": "Are you calling regarding property 46 Glenn Ave, Northmead?",
  "matched": true,
  "roles": ["TENANT"],
  "properties": [{ "id": 123, "address": "46 Glenn Ave, Northmead" }]
}
```

- `roles`: TENANT | OWNER | TRADIE (can be multiple; empty if no match)
- Agent speaks `responseText` verbatim or naturally

### create_ticket (TBD on Fixerr)

```
POST https://fixerr.io/api/voice/tickets
```

```json
{
  "phoneNumber": "+61412345678",
  "propertyId": 123,
  "problem": "Hot water not working in ensuite",
  "callerName": "Sarah",
  "category": "PLUMBING",
  "urgency": "HIGH"
}
```

Expected response:

```json
{
  "success": true,
  "ticketId": "TKT-12345",
  "responseText": "I've logged your plumbing issue. Reference TKT-12345. A tradie will contact you within 24 hours."
}
```

### Webhook (optional)

`call_analyzed` — audit log, CRM sync, fallback if ticket failed mid-call.

## Retell dashboard setup

| Item | Setting |
|------|---------|
| Prompt | Paste from `agent-prompt.txt` |
| Function `caller_lookup` | POST lookup URL, **Payload: args only**, `phoneNumber` = `{{call.from_number}}` |
| Function `create_ticket` | POST tickets URL when live |
| End Call tool | Only after ticket + goodbye (see prompt) |
| Phone number | Assign agent to +12495075008 |

## Auth

- `X-Retell-Signature` on all function hits (verify with Retell API key)
- Optional: `Authorization: Bearer <shared-key>`

## Why calls were ending early

`agent_hangup` = agent used end_call too soon. Prompt now requires: **lookup → property → issue → ticket → thank you → end**.
