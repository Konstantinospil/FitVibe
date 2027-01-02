# Production Docker contract

`infra/docker/prod/compose.yml` is the single authoritative production Compose template.

The CD workflow checks out the exact successful `main` commit and installs this file as:

`/srv/stacks/fitvibe/compose.yml`

The production host therefore must not maintain an independent Compose definition.

## Required host configuration

The [setup wizard](../../setup/README.md) writes these settings, and CD stops if it has to run first. All settings are in [`production.env.example`](../../setup/production.env.example).

`/srv/stacks/fitvibe/.env` supplies host-specific configuration and secrets. At minimum it must define:

- `POSTGRES_PASSWORD` (at least 16 characters, or the backend refuses to start)
- `ADMIN_PASSWORD` (at least 16 characters and not a common one, provisioned privately before the first database seed; never commit the password)
- `METRICS_TOKEN` (at least 32 characters), only together with `METRICS_ENABLED=true`
- application variables required by `.env`/the backend runtime

`INGRESS_IMAGE`, `BACKEND_IMAGE`, `FRONTEND_IMAGE`, `BACKOFFICE_IMAGE`, `POSTGRES_IMAGE`, `CLAMAV_IMAGE`, and `REDIS_IMAGE` are injected by CD from the successful main CI image-digest artifact. The production host does not maintain these image references in `.env`.

All production images must resolve to immutable SHA-256 digest references. CD rejects mutable tags.

## Service contract

The backend waits for healthy PostgreSQL, ClamAV, and Redis services. ClamAV signatures persist in `clamav_signatures`, PostgreSQL data persists in `db_data`, and Redis uses AOF plus the persistent `redis_data` volume. Production sets `REDIS_ENABLED=true`; the backend fails startup rather than falling back to the in-memory queue if Redis is unavailable.

The browser-facing entry point is the dedicated Nginx ingress on port 80. It proxies `/api/*` to `backend:4000` and all other application traffic to `frontend:4173` on the Docker network. The backend keeps a loopback-only `127.0.0.1:4000` binding for host diagnostics; browsers must never use that port directly. Compose explicitly sets backend `PORT=4000` to prevent the host's `.env` from changing the internal service contract.

Backoffice is published on host port `8081` and proxies API and health requests to `backend:4000`. It must be restricted to trusted networks by host firewall/Tailscale policy. If the Backoffice is used from a different browser origin (`http://<tailscale-host-or-ip>:8081`), include that exact origin in both `ALLOWED_ORIGINS` and `CSRF_ALLOWED_ORIGINS` in the host's private `.env`. Never use a wildcard origin.

### Tailscale PoC auth profile

For the current HTTP-only private Tailscale stage, the production host `.env` must explicitly use host-only cookies and disable the Secure flag only as a temporary PoC exception:

```env
COOKIE_DOMAIN=
COOKIE_SECURE=false
FRONTEND_URL=http://<tailscale-host-or-ip>
APP_BASE_URL=http://<tailscale-host-or-ip>
ALLOWED_ORIGINS=http://<tailscale-host-or-ip>,http://<tailscale-host-or-ip>:8081
CSRF_ALLOWED_ORIGINS=http://<tailscale-host-or-ip>,http://<tailscale-host-or-ip>:8081
```

Do not carry `COOKIE_SECURE=false` into an Internet-facing deployment. The public HTTPS profile must set `COOKIE_SECURE=true` and retain host-only cookies.

### Backups

This stack schedules no backups ([ADR-050](../../../docs/2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-050-no-backups-in-the-mvp-and-account-deletion.md)): losing the server loses its data. If you back up the database or the `media_data` volume yourself, keep each copy no longer than `backup_erasure_days` on the Legal page of the Backoffice (14 days by default), so deleted accounts don't outlive that period in a backup. See `infra/scripts/README.md` for the backup script.

### Persistent user media

The backend saves uploaded avatars and progress photos under `MEDIA_STORAGE_ROOT=/app/storage`. The writable `media_data` Docker volume is mounted there in the production Compose file. This volume persists across backend container replacement and must be included in any server backups alongside the database. Never run `docker compose down --volumes` on the production stack.

The backend runs as the unprivileged `nodeapp` user, so that user must own the volume. The image creates `/app/storage` with that owner, and Docker copies it to a volume that is still empty. If a volume was created by an older image or filled by root, correct it once; the command changes ownership only. It uses `docker exec`, because `docker compose` needs the image variables that only CD sets:

```bash
backend="$(docker ps -q --filter label=com.docker.compose.project=fitvibe --filter label=com.docker.compose.service=backend)"
docker exec -u root "$backend" chown -R nodeapp:nodeapp /app/storage
```

**Migration of existing uploads:** Before switching an already-running installation to this volume, copy media from the old backend container's storage directory (usually `/app/storage`) into the new volume. Otherwise the database will retain media records pointing to images that are no longer accessible. Plan this as a stopped-backend maintenance operation: preserve an independent backup, create the new named volume, copy the complete old storage tree (including `avatars/` and `progress/`) with permissions intact, and verify representative files against `GET /api/v1/users/avatar/:id` after deployment. Do not remove the old container until migration and verification are complete. Files already lost to an earlier container recreation require recovery from backups or re-upload.

## Validation

Run:

`bash scripts/validate-production-compose.sh`

The validator executes `docker compose config`, checks required services and dependencies, rejects self-dependencies, verifies ClamAV and Redis persistence, and rejects mutable image references.
