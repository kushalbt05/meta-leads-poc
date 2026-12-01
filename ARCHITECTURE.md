# Architecture

## Overview

This proof of concept moves a Meta lead into an already-open Expo React Native screen. Meta sends a webhook containing a lead ID; the Node.js backend retrieves the submitted fields from the Graph API, saves the lead, then broadcasts it to connected app clients.

```mermaid
sequenceDiagram
    participant Lead as Meta Lead Ads Testing Tool
    participant Meta as Meta Webhook
    participant Tunnel as Cloudflare Quick Tunnel (HTTPS)
    participant API as Node.js backend
    participant Graph as Meta Graph API
    participant Store as JSON lead store
    participant App as Expo React Native app

    Lead->>Meta: Submit test form
    Meta->>Tunnel: POST /webhooks/meta (lead ID)
    Tunnel->>API: Forward request to localhost:4123
    API-->>Meta: Acknowledge notification
    API->>Graph: Fetch lead fields using Page access token
    Graph-->>API: Name, email, phone, form and ad IDs
    API->>Store: Save/deduplicate lead
    API-->>App: Broadcast lead:new over SSE or Socket.IO
    App->>API: Initial GET /api/leads
```

The app also has a separate local simulation path. The **Simulate a test lead** button calls `POST /api/demo/leads`; that record is tagged `simulation` and shown as **DEMO**. It demonstrates the app's live update flow without representing a Meta submission. Clearing demo entries uses `DELETE /api/demo/leads` and preserves Meta leads.

## Components

| Component | Responsibility |
| --- | --- |
| `backend/src/server.js` | Node built-in HTTP server, webhook verification and receipt, REST endpoints, event broadcasting, and optional Socket.IO support. Default port is `4123`. |
| `backend/src/meta.js` | Calls the Graph API for the lead ID in a webhook and maps Meta's `field_data` into name, email, and phone. |
| `backend/src/store.js` | Stores leads in `backend/data/leads.json`, sorts them by creation time, deduplicates Meta notifications by lead ID, and removes only simulated records. |
| `mobile/App.tsx` | Expo/React Native lead list, initial fetch, live event handling, source badges, and demo controls. |
| `mobile/sse.ts` | Small Server-Sent Events (SSE) reader for React Native. |

## Main API and events

| Route/event | Purpose |
| --- | --- |
| `GET /health` | Backend health check. |
| `GET /api/leads` | Initial list for the app. |
| `GET /api/events?stream=1` | SSE stream; sends the initial list and later events. |
| `GET /webhooks/meta` | Meta webhook challenge verification using `META_VERIFY_TOKEN`. |
| `POST /webhooks/meta` | Receives `leadgen` notifications, acknowledges them, then fetches the lead details. |
| `POST /api/demo/leads` | Adds a clearly marked local simulation lead. |
| `DELETE /api/demo/leads` | Removes simulation leads only. |
| `lead:new`, `leads:initial`, `leads:replace` | Events used by the app over SSE or Socket.IO. |

## Network and configuration

- The backend listens locally on port `4123` by default.
- On an Android emulator, the app can reach the laptop backend at `http://10.0.2.2:4123`. A physical phone uses the laptop's LAN address; iOS Simulator can use `localhost`.
- Meta needs to reach the webhook from outside the laptop. A Cloudflare Quick Tunnel provides a temporary public HTTPS address and forwards requests to the local backend. The Meta callback path is `/webhooks/meta`. The tunnel URL changes when a new Quick Tunnel is created, so it is configured in Meta rather than committed here.
- Backend secrets and environment-specific values belong in ignored `.env` files. Use the `.env.example` files as templates; never commit Page access tokens, app secrets, or verify tokens.
- `EXPO_PUBLIC_REALTIME=sse` selects SSE; when backend dependencies are installed, Socket.IO is also available.

## Scope and limitations

- This is a single-process demonstration. The JSON file store is suitable for a local PoC, not concurrent production workloads.
- Meta's webhook carries a lead ID; retrieving private lead fields requires a valid Page access token and the required lead retrieval access.
- The app's simulated leads are intentionally separate from actual Meta leads.
- Cloudflare Quick Tunnels are temporary. For a stable deployment, use a persistent public HTTPS service and a production data store.
