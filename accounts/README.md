# Levora account service

Run this directory as a separate Node 22+ service behind HTTPS. Use npm ci --omit=dev and npm start. For tests use npm ci and npm test. The tests run with pg-mem and capture mail locally.

Set DATABASE_URL to a dedicated Renviq PostgreSQL connection with verified TLS, RELYKIT_API_KEY to a server-only sending key, and RELYKIT_FROM to a verified sender. PORT defaults to 8080. The service creates levora_accounts, levora_codes and levora_sessions on first start. Never ship database or mail credentials to the desktop.

Expose POST /account over HTTPS. Set LEVORA_AUTH_ORIGIN on the desktop to that HTTPS origin, or put it in the user's levora/.env. For web builds reverse-proxy /account on the app origin. Do not log request bodies. Configure IP limits at the edge, since the service sees the proxy address. The in-memory rate limit assumes a single instance. Schedule removal of expired sessions and codes before production.

Verification and password reset use emailed codes rather than links. Registration checks the code when the completed form is submitted. Roles are profile labels only. Sessions last up to 12 hours and are kept in memory. This service handles identity only. It does not sync, encrypt, isolate or gate access to the shared local song library. A local profile is scoped to the desktop or browser storage, and has a separate one-time recovery code.
