# Staging deployment (Railway)

Terra IA staging runs in the Railway workspace `incoders-clients`, project `terra-ia`, environment `staging`. There is
no production environment yet; when the project advances, production is created from staging with the same services,
variables (new secrets) and migrations. Secrets live only in Railway variables, never in this repository.

## Services

| Service | Source | Exposure | Notes |
|---|---|---|---|
| `Postgres` | Railway PostgreSQL template | Private network only (no TCP proxy) | Volume backups from the Railway dashboard or MCP. |
| `api` | `Dockerfile` at the repository root, branch `staging` | Private network only (no public domain) | Pre-deploy `dotnet AgroOperations.Api.dll migrate`; healthcheck `/api/v1/health`. |
| `web` | `web/Dockerfile`, build context = repository root, branch `staging` | Public Railway domain | Healthcheck `/backoffice`; proxies only `/api/v1` to the API. |

The API must never get a public domain: it trusts the `X-Forwarded-For` value that the web proxy sets from Railway's
edge `X-Real-IP` for login rate limits.

## Branches and delivery

Two long-lived branches, both protected on GitHub (no force push, no deletion, linear history):

- `staging`: Railway `api` and `web` (environment `staging`) deploy every push to this branch automatically.
- `main`: the default branch and the future production source. It always follows `staging`, so production starts
  from the same history without a large catch-up.

Delivery of a change:

1. Work on a feature branch from `staging`; commit work units with their tests and docs.
2. Before a migration that touches stored data, take a Railway volume backup of `Postgres` (and a local dump).
3. Check that `origin/staging` is an ancestor of the branch, then fast-forward `staging` and push it:
   `git switch staging && git merge --ff-only <branch> && git push origin staging`. Railway builds `api` (pre-deploy
   `migrate`) and `web` from that commit.
4. Confirm both deployments reach SUCCESS on that commit and that the served web carries the change.
5. Fast-forward `main` to the same commit and push it: `git switch main && git merge --ff-only staging && git push
   origin main`. `main` and `staging` point to the same commit after every delivery.

Pending owner step (2026-12-17): the Railway GitHub app has no access to `Incoders-Tools/agro-operations`, so Railway
accepts the `staging` branch on connect, deploys once, and then drops the trigger (`branch: null`); pushes do not
start builds. Until the owner grants the app access (GitHub, account Incoders-Tools: Settings > Applications >
Installed GitHub Apps > Railway > Configure > Repository access > add agro-operations), deliver with step 3 and then
redeploy `api` and `web` on the pushed commit, and reconnect both services to `staging` once access exists.

Never force-push either branch. A manual redeploy by commit (`railway redeploy` with an explicit commit) is only a
fallback when the automatic deployment cannot run.

## Variables

`api`:
- `ASPNETCORE_ENVIRONMENT=Staging` (any value except `Development` enables personal accounts).
- `AGRO_DATABASE=${{Postgres.DATABASE_URL}}` (private URL; the API accepts the `postgres://` form).
- `ASPNETCORE_HTTP_PORTS=8080`, `PORT=8080`.
- `AGRO_BOOTSTRAP_ADMIN_EMAIL`, `AGRO_BOOTSTRAP_ADMIN_PASSWORD`: create the first administrator (with a forced password
  change) only when no active administrator exists. Set the password from the CLI so it never appears in chats or logs,
  and remove it once the administrator has logged in and changed it.

`web`:
- `AGRO_BACKOFFICE=1` (enables the backoffice, HSTS and the production gate; the synthetic demo `/` stays 404).
- `AGRO_API_URL=http://${{api.RAILWAY_PRIVATE_DOMAIN}}:8080`.
- `PORT=3000` (the public domain targets port 3000).

## Migrations

Every deploy of `api` runs `migrate` before starting: it applies the embedded `Persistence/Migrations/*.sql` not yet
recorded in `schema_migrations`, one transaction per file, under an advisory lock. The local launcher uses the same
runner (it baselined the older private database at `014_user_preferences.sql`).

## Loading data from the private local database

Used once on 2026-12-15 to seed staging with the data extracted from the engineers' workbooks and documents. It keeps
the database private by piping through `railway ssh` instead of a TCP proxy:

1. Back up the staging Postgres volume.
2. Build a load script in a scratch directory outside the repository: a guard that aborts when staging already holds
   data beyond the migration seeds, `DELETE` of the seeded catalogs (contractors, labor types, crops, stages), `SET LOCAL
   session_replication_role = replica`, then `pg_dump --data-only` of the business tables from the local container
   (not accounts, preferences, keys or `schema_migrations`), all in one transaction.
3. Pipe it with `railway ssh --service Postgres --environment staging -- psql -U postgres -d railway`.
4. Compare row counts per table and check for orphaned references; delete the scratch directory.

## Access

The administrator creates every account in Administración › Usuarios; the temporary password is shown once and must
be changed at the first login. See `docs/help/usuarios.md` and `docs/help/acceso-local.md`.
