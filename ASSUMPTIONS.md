# Assumptions

- The proof of concept targets one test Facebook Page and one lead form.
- Meta webhook notifications contain a lead ID. The backend uses a Page access token to retrieve the submitted form fields from the Graph API.
- A live Meta webhook requires a publicly reachable HTTPS callback. Localhost by itself cannot receive Meta callbacks.
- The app uses Expo to run React Native with minimal native setup. A phone must reach the backend over the same LAN or a deployed address.
- JSON file persistence is sufficient for a single-process demonstration. A production system would use a managed database and secure secret storage.
- The simulation button creates a clearly labeled local example and demonstrates the app's update path. It does not establish that Meta integration works.
- Socket.IO is the intended installed configuration. The backend also supports an SSE stream through Node's built-in HTTP module for environments where dependencies cannot be downloaded.
- No Meta credentials, test Page, public HTTPS host, GitHub account/repository, or personal recording content were supplied with the assignment brief.

## Outstanding live setup

1. Set the Page access token, verify token, and optional Page ID in `backend/.env`.
2. Deploy/tunnel the backend on HTTPS, then configure the callback and `leadgen` subscription in Meta.
3. Run the Meta Lead Ads Testing Tool and confirm a real event appears in the open app with a META badge.
