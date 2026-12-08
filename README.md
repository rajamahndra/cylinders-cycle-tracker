# Cylinders Cycle Tracker

Internal app for tracking the lifecycle of gas cylinders. Built with ASP.NET Core 8 Controllers, EF Core, SQLite, and React.

## Run locally

Requires the .NET 8 SDK and Node.js 24. From the project root, create `.env` if it does not already exist:

```bash
cp -n .env.example .env
```

Open `.env` and set both values for the local account:

```dotenv
Auth__Username=operator
Auth__Password='replace-with-your-own-password'
```

Replace the example password before starting the app. Keep `.env` private and do not commit it. These variables are for the backend only; Vite does not use them. If you change either value, reload `.env` and restart the backend.

Terminal 1 (Git Bash, from the project root):

```bash
set -a
source ./.env
set +a
ASPNETCORE_ENVIRONMENT=Development dotnet run --project backend/Samator.Api -- --urls http://localhost:8080
```

Terminal 2 (from the project root):

```bash
npm --prefix frontend ci
npm --prefix frontend run dev
```

Open `http://localhost:5173` and sign in with `Auth__Username` and `Auth__Password` from `.env`. Vite proxies `/api` to the backend. On first startup, the backend creates SQLite and seeds 87 sample records. The local database is at `backend/Samator.Api/storage/cylinders.db`.

## Tests

```bash
dotnet test CylindersCycleTracker.sln -c Release --logger "console;verbosity=minimal"
npm --prefix frontend test
npm --prefix frontend run build
```

Backend tests use in-memory SQLite and cover status transitions, unique serial numbers, pagination, search, date filtering, summaries, and sign-in sessions. Frontend tests cover required login fields, empty search results, date range selection, and the change confirmation and conflict dialogs.

Earlier screenshots: [backend tests](docs/test-backend.png) · [frontend tests](docs/test-frontend.png) · [login](docs/login-desktop.png) · [desktop inventory](docs/inventaris-desktop.png) · [mobile inventory](docs/inventaris-mobile.png).

## Deploy to Dokploy

1. Use the **Dockerfile** at the project root, one replica, and internal port `8080`. React and the API are served from the same origin.
2. Set `Auth__Username` and `Auth__Password` in the Dokploy environment. Do not reuse the local demo password.
3. Mount a named volume at `/app/data` to preserve SQLite data and session keys across redeployments. For a bind mount, grant write access to UID `1654` (`app`). Restrict access to the volume and its backups.
4. Point Cloudflare Tunnel at the container's HTTP port `8080`. Open the app over HTTPS so the `Secure` cookie works. Verify sign-in and data persistence after redeploying.

The single account is for demos, not a substitute for IAM. Do not publish operational data with the demo setup. Use an access control layer such as Cloudflare Access if the demo should not be public.

## API

| Method | Path | Description |
| --- | --- | --- |
| POST | `/api/auth/login` | JSON body: `username`, `password`. Sets the session cookie. |
| GET | `/api/auth/session` | Checks the current session (200/401). |
| POST | `/api/auth/logout` | JSON body: `{}`. Clears the session cookie (204). |
| GET | `/api/cylinders` | Optional query: `search`, `status`, `updatedFrom`, `updatedTo`, `page=1`, `pageSize=10` (max 50). Date bounds are inclusive in `Asia/Jakarta` and use `YYYY-MM-DD`. |
| GET | `/api/cylinders/summary` | Inventory total and counts by status. Unaffected by table filters. |
| GET | `/api/cylinders/{id}` | Cylinder details (200/404). |
| POST | `/api/cylinders` | Body: `serialNumber`, `gasType`. Initial status: `Empty` (201/400/409). |
| PUT | `/api/cylinders/{id}` | Body: `serialNumber`, `gasType`. Leaves status unchanged (200/400/404/409). |
| POST | `/api/cylinders/{id}/status` | Body: `status`; `customerName` is required for `Delivered` (200/400/404/409). |

## Decisions and assumptions

- Seed records have no `id`. Initial IDs follow array order (1–87). SQLite assigns new IDs.
- Serial numbers and recipient names are trimmed before saving. Serial numbers are uppercased, and the SQLite unique index uses `NOCASE`. Substring searches treat `%`, `_`, and apostrophes as literal characters. Recipient searches use an internal column normalised by .NET for case-insensitive matching of accented letters.
- Results are sorted by `lastUpdated` descending, then by `id` ascending. Out-of-range pages are empty; `pageSize` below 1 is rejected.
- Details can be edited for `Retired` cylinders, but their status cannot change. Recipient names are ignored and stored as `null` on transitions other than `Delivered`.
- The server sets `lastUpdated` in UTC. Concurrent edits to the same cylinder can return 409 so the client reloads before retrying.
- `EnsureCreated` handles the initial schema. Use EF Core migrations before changing a deployed schema.

## Future work

Add role-based authorisation, status transition history, and idle cylinder reports before operational use.

## AI assistance

AI assisted with project structure design, UI improvements, automated testing, and setup documentation.
