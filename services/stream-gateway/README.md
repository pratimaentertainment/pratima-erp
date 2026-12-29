# FRAMIQ Google Drive Stream Gateway (`services/stream-gateway`)

Lightweight, stateless, zero-disk Node.js HTTP streaming worker that offloads Google Drive (`drive.file` / OAuth) single-file downloads and Store-mode (`zlib level: 0`) ZIP streams away from Vercel serverless limits.

## Architecture
1. Client Portal (`https://pratima-erp.vercel.app/gallery/selection/[id]`) calls the `createDriveStreamTicketAction` Server Action to mint a short-lived HMAC-SHA256 `ticket` (`exp <= 900s`).
2. Browser initiates a direct download to `${STREAM_GATEWAY_URL}/v1/file?ticket=...` or `${STREAM_GATEWAY_URL}/v1/zip?ticket=...`.
3. Gateway verifies the ticket signature & expiry locally, then makes an HMAC-signed `POST` to `${FRAMIQ_APP_URL}/api/internal/stream-manifest` (120s replay window) to obtain the file list and a fresh short-lived Google Drive `accessToken`.
4. Gateway pipes `drive/v3/files/{id}?alt=media&supportsAllDrives=true` directly to the browser (or through `archiver('zip', { zlib: { level: 0 } })`) with zero local temp files and bounded concurrency (`ZIP_FETCH_CONCURRENCY=4`).

## Environment Variables
- `PORT` (default `8080`)
- `FRAMIQ_APP_URL` — e.g. `https://pratima-erp.vercel.app`
- `STREAM_GATEWAY_SECRET` — **>= 32 chars**, must match Vercel's `STREAM_GATEWAY_SECRET`
- `ALLOWED_ORIGINS` — optional comma-separated origins
- `ZIP_FETCH_CONCURRENCY` — `1..8` (default `4`)

## Local Verification
```bash
npm install
npm run build
npm run test:smoke
```

## Deploy to Fly.io / Railway / Render / Cloud Run
1. Deploy this `services/stream-gateway` folder using the included `Dockerfile`.
2. Set `FRAMIQ_APP_URL`, `STREAM_GATEWAY_SECRET`, and optional `ALLOWED_ORIGINS` on the gateway host.
3. On Vercel Production, set:
   - `STREAM_GATEWAY_URL=https://your-gateway-domain`
   - `STREAM_GATEWAY_SECRET=<exact same >=32 char secret>`
4. Redeploy Vercel — Client Portals automatically detect `STREAM_GATEWAY_URL` + `STREAM_GATEWAY_SECRET` and switch Google Drive downloads to direct streamed ZIPs & single files.
