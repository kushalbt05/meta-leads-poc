# Meta Lead Ads + React Native PoC

A small end-to-end demo: Meta lead webhook → Graph API lead lookup → JSON file store → Socket.IO → Expo React Native dashboard. A clearly marked local simulation endpoint is included so the live-update path can be demonstrated before Meta account setup is ready.

[Try the interactive pipeline demo](https://kushalbt-meta-lead-pipeline.vercel.app/) — Send a sample lead, follow it to the dashboard, then retry the same event to see deduplication in action. This browser simulation uses sample data and requires no Meta or Expo setup.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the system diagram, component responsibilities, data flow, endpoints, and PoC limitations.

## Requirements

- Node.js 20 or newer
- npm
- Expo Go on a phone, or an Android/iOS simulator
- For real Meta events: a Meta developer app, test Page/form, Page access token with lead retrieval permission, and a publicly reachable HTTPS callback URL

## Run locally

Open two terminals from this directory.

**Terminal 1 — backend**

```sh
npm install
copy backend/.env.example backend/.env
npm run start:backend
```

Start the backend directly with `node backend/src/server.js`. The webhook, health check, lead list, simulation endpoint and Server-Sent Events are built with Node's built-in modules and do not require npm packages. In `mobile/.env`, keep `EXPO_PUBLIC_REALTIME=sse` to use this fallback with the Expo app; set it to `socketio` (or remove it) when running with installed backend packages.

The API is on `http://localhost:4123`. Confirm it with `http://localhost:4123/health`.

**Terminal 2 — mobile app**

```sh
copy mobile/.env.example mobile/.env
```

Edit `mobile/.env` and set `EXPO_PUBLIC_API_URL` to the computer's address reachable from the device:

- Android emulator: `http://10.0.2.2:4123`
- iOS simulator: `http://localhost:4123`
- Physical phone: `http://<computer-LAN-IP>:4123` (phone and computer on the same Wi-Fi)

Install the mobile dependencies (`npm install`) when registry access is available, then run:

```sh
npm run start:mobile
```

Scan the Expo QR code with Expo Go. Press **Simulate a test lead**; a DEMO lead should appear without refreshing. You can also trigger one from a terminal:

```sh
curl -X POST http://localhost:4123/api/demo/leads -H "Content-Type: application/json" -d "{\"name\":\"Asha Example\",\"email\":\"asha@example.com\",\"phone\":\"+91 98765 43210\"}"
```

Simulation entries are local examples; they are not Meta leads.

## Connect Meta

1. Create `backend/.env` from the example. Set a private random `META_VERIFY_TOKEN`, `META_APP_SECRET`, and `META_PAGE_ACCESS_TOKEN`. Optionally set `META_PAGE_ID` to ignore events from other Pages. Keep `.env` private; it is ignored by git. When an App Secret is configured, the backend checks Meta's `X-Hub-Signature-256` before accepting notifications.
2. Deploy/tunnel the backend over public HTTPS. Set the `mobile/.env` URL to the public backend URL only if the phone needs to reach that deployment.
3. In the Meta app dashboard, add Webhooks, select the Page object, and subscribe the `leadgen` field. Set callback URL to `https://<host>/webhooks/meta` and verification token to the exact `META_VERIFY_TOKEN` value.
4. Install/subscribe the app on the test Page's `leadgen` field. Meta documents Page access and permissions including `leads_retrieval`, `pages_manage_metadata`, `pages_show_list`, `pages_read_engagement`, and `ads_management`; availability depends on your app/Page access. Use Meta's Lead Ads Testing Tool to submit a test lead.
5. Meta POSTs a notification with a lead ID. The backend acknowledges the event, retrieves `field_data` from the Graph API using the Page token, persists the lead, and broadcasts `lead:new` to connected clients.

The backend only stores lead details after Graph API retrieval succeeds. If it logs a token, permission, or API version error, check the Page token and lead retrieval access. Meta can retry webhook notifications; real leads are deduplicated by lead ID.

## Endpoints and data

- `GET /health` — health check
- `GET /api/leads` — current leads
- `GET /webhooks/meta` — Meta webhook verification
- `POST /webhooks/meta` — Meta leadgen notifications
- `POST /api/demo/leads` — local simulated event
- Socket.IO events: `leads:initial`, `lead:new`

The default database is `backend/data/leads.json`, which is created at runtime and ignored by git. This file store is suitable for a single-process demo; use a managed database for production.

## Assumptions and scope

- One test Page is sufficient for the proof of concept.
- The backend is publicly reachable over HTTPS for actual Meta webhook delivery; local-only execution supports the simulation path.
- A Meta webhook provides a lead ID; private form fields are retrieved separately with the Page access token.
- Expo is used to keep React Native setup quick. The screen is intended for development/demo use.
- The local simulation is explicitly labeled and does not claim to verify Meta integration.

## Troubleshooting

- **App says backend unavailable:** confirm the backend is running, use the correct LAN IP for a phone, and allow Node through the local firewall.
- **Socket says offline:** check that the app's API URL includes the right host and port and is reachable from the device.
- **Meta verification fails:** confirm the callback is HTTPS/public and the verify token exactly matches `META_VERIFY_TOKEN`.
- **Notification arrives but no lead is stored:** check backend logs, Page token validity, lead retrieval permissions, and the Graph API response.
