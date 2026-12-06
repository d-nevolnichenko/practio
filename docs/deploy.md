# Deployment

Single-host Docker Compose stack. CI builds the images and pushes them to GitHub Container Registry (GHCR). The settings live in the `production` environment on GitHub. On every deploy, CI copies two files to the server and restarts the stack, so the server holds nothing else.

```
push to main ─▶ CI: checks, e2e ─▶ build images ─▶ ghcr.io/d-nevolnichenko/practio-*:<sha>
                                                              │
CI copies docker-compose.prod.yml + .env.prod ─▶ server: docker compose pull && up

:443 ──▶ web (Caddy) ──/api/*──▶ api (NestJS :3000) ──▶ postgres (volume)
              └─ /* ──▶ SPA (index.html fallback)
```

| Service    | Image                                   | Built from                  | Notes                                                                                                |
| ---------- | --------------------------------------- | --------------------------- | ---------------------------------------------------------------------------------------------------- |
| `web`      | `ghcr.io/d-nevolnichenko/practio-web`   | `docker/Dockerfile#web`     | Caddy: automatic Let's Encrypt TLS for the `WEB_ORIGIN` host, serves `apps/web/dist`, proxies `/api` |
| `api`      | `ghcr.io/d-nevolnichenko/practio-api`   | `docker/Dockerfile#api`     | Webpack bundle plus pruned production deps (`nx run @practio/api:prune`); runs migrations on boot    |
| `postgres` | `postgres:17-alpine`                    |                             | Internal network only; data in the `postgres-data` volume                                            |
| `seed`     | `ghcr.io/d-nevolnichenko/practio-tools` | `docker/Dockerfile#builder` | `tools` profile, one-off demo data                                                                   |

Every image is tagged with the commit SHA and `latest`. Because nothing is built on the server, a small VM is enough: 1 GB of RAM plus 1–2 GB of swap.

What's on the server:

```
/opt/practio/
  docker-compose.prod.yml   copied by CI on every deploy
  .env.prod                 written by CI on every deploy, from the GitHub settings
```

## Configuration

All settings are stored in the `production` environment on GitHub (Settings → Environments → `production`). Passwords and keys are **secrets**: GitHub hides them and never shows them again. Plain settings are **variables**. `.env.prod.example` lists every setting with a description, in the same sections as `.env.example` (local development) and `docker/local-prod.env` (the local production stack).

| Name                         | Kind     | Required | Value                                                                                              |
| ---------------------------- | -------- | -------- | -------------------------------------------------------------------------------------------------- |
| `WEB_ORIGIN`                 | variable | yes      | The public URL without a trailing slash: `https://<your-domain>` or `https://<server-ip>.sslip.io` |
| `DB_PASSWORD`                | secret   | yes      | `openssl rand -hex 24`                                                                             |
| `JWT_ACCESS_SECRET`          | secret   | yes      | `openssl rand -hex 32`                                                                             |
| `JWT_REFRESH_SECRET`         | secret   | yes      | `openssl rand -hex 32`, different from the access one                                              |
| `PASSWORD_RESET_TTL_SECONDS` | variable | no       | How long a reset link works, in seconds; default `1800`                                            |
| `MAIL_FROM`                  | variable | no       | Sender, e.g. `Practio <no-reply@example.com>`                                                      |
| `SMTP_HOST`                  | variable | no       | Without it, password reset links go to the API log                                                 |
| `SMTP_PORT`                  | variable | no       | Default `587`                                                                                      |
| `SMTP_SECURE`                | variable | no       | `true` for port 465                                                                                |
| `SMTP_USER`                  | variable | no       |                                                                                                    |
| `SMTP_PASSWORD`              | secret   | no       |                                                                                                    |
| `DEPLOY_HOST`                | secret   | yes      | Server IP or hostname. Until it is set, the deploy is skipped                                      |
| `DEPLOY_USER`                | secret   | yes      | SSH user, `deploy`                                                                                 |
| `DEPLOY_SSH_KEY`             | secret   | yes      | The private deploy key (see [One-time setup](#one-time-setup))                                     |
| `DEPLOY_PATH`                | secret   | yes      | Folder on the server, `/opt/practio`                                                               |
| `DEPLOY_PORT`                | secret   | no       | When SSH doesn't listen on 22                                                                      |

The deploy job writes these into `.env.prod`, together with `IMAGE_TAG` (the commit it deploys). Compose sets `NODE_ENV=production` and `TRUST_PROXY=1`, and `DB_USER` and `DB_NAME` default to `practio`. The API validates all its settings at startup (`apps/api/src/shared/config/environment.ts`).

**Keep a copy of the secrets somewhere safe**, such as a password manager. GitHub can't show them again.

**To change a setting**, edit it on GitHub and re-run the latest deploy (Actions → the run → Re-run jobs). Edits made directly in `.env.prod` on the server are overwritten by the next deploy.

**To change the database password**, generate a new one (`openssl rand -hex 24`), save it as the `DB_PASSWORD` secret and re-run the latest deploy. That's all: Postgres stores its own copy of the password from when the database was created, and every deploy sets that copy to `DB_PASSWORD` (`ALTER ROLE … PASSWORD`, run inside the Postgres container, where no password is needed) before the API restarts. The API and the database can't end up with different passwords.

## Commands

On the server, as `deploy` (no Node.js needed):

```sh
cd /opt/practio
alias dc='docker compose -f docker-compose.prod.yml --env-file .env.prod'

dc ps                                    # containers and their status
dc logs -f api
dc --profile tools run --rm seed         # demo data; re-run to shift dates to today
dc exec postgres pg_dump -U practio practio > backup.sql
```

**Rollback:** in Actions, open the run of an older commit on `main` and re-run its `deploy` job. It writes that commit's `IMAGE_TAG` and starts its images. Migrations aren't reverted automatically.

**Nightly demo reset** (optional, for a public demo): re-run the seed every night so the demo clinic's appointments stay on current dates and visitors' edits disappear. As the deploy user, `crontab -e`:

```
0 3 * * * cd /opt/practio && docker compose -f docker-compose.prod.yml --env-file .env.prod --profile tools run --rm -T seed >> /home/deploy/practio-seed.log 2>&1
```

`-T` because cron has no terminal; without it `docker compose run` can stop with "the input device is not a TTY". The seed restores the demo accounts' passwords, working hours and appointments. Patients and employees that visitors add stay until you remove them.

## Continuous deployment

`.github/workflows/main.yml` runs on every push to `main`:

1. `checks` and `e2e` run the tests.
2. `publish` builds the `api`, `web` and `tools` images and pushes them to GHCR, tagged with the commit SHA.
3. `deploy` runs the scripts in `scripts/deploy/`. The workflow only calls them in order; each script starts with a comment saying what it does:

   | Step                                                                                    | Script                 | Runs on                    |
   | --------------------------------------------------------------------------------------- | ---------------------- | -------------------------- |
   | Check the settings: skip without `DEPLOY_HOST`, fail on a missing one                   | `check-settings.sh`    | CI runner                  |
   | Write `.env.prod` from the GitHub settings, next to a copy of `docker-compose.prod.yml` | `write-env.sh`         | CI runner                  |
   | Write the deploy key and an SSH alias `server`                                          | `setup-ssh.sh`         | CI runner                  |
   | Copy the two files to the server                                                        | `scp` in the workflow  | CI runner                  |
   | Free disk, pull the images, sync the Postgres password, restart, remove old images      | `on-server.sh`         | the server, piped over SSH |
   | Request `$WEB_ORIGIN/api/clinic-settings` and fail if the API doesn't answer            | `curl` in the workflow | CI runner                  |

   `on-server.sh` is sent over SSH and never stored on the server. To redeploy by hand (the version in `IMAGE_TAG` of the server's `.env.prod`):

   ```sh
   ssh deploy@<server-ip> 'cd /opt/practio && bash -s' < scripts/deploy/on-server.sh
   ```

   The `checks` job runs `shellcheck` on these scripts.

- Each run deploys the images of the commit it tested, not whatever `main` points to later.
- A newer push to `main` cancels the older run's checks and publish, and with them its deploy. A deploy that has started is never cancelled, and deploys never overlap.
- Pushes to other branches never publish or deploy.
- Until `DEPLOY_HOST` is set, the job skips the deploy and passes. Once it is set, any missing required setting fails the job with a list of what's missing.

### One-time setup

1. **Create the server**: Ubuntu, at least 1 GB of RAM, your SSH key, and a firewall that allows TCP 22, 80 and 443 and UDP 443.
2. **Prepare it** as root. That's all the server needs: Docker, a user and an empty folder.

   ```sh
   adduser --disabled-password --gecos "" deploy
   curl -fsSL https://get.docker.com | sh
   usermod -aG docker deploy
   # 1-2 GB of swap, for spikes such as the seed
   fallocate -l 1G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
   echo '/swapfile none swap sw 0 0' >> /etc/fstab
   mkdir -p /opt/practio && chown deploy:deploy /opt/practio
   ```

3. **Create a deploy-only SSH key** on your own machine, with no passphrase, and install it for the deploy user:

   ```sh
   ssh-keygen -t ed25519 -C "practio-deploy" -f practio-deploy -N ""
   ssh-copy-id -i practio-deploy.pub deploy@<server-ip>
   ```

4. **In GitHub**, go to Settings → Environments → New environment, and create an environment named `production`. Under _Deployment branches and tags_, choose _Selected branches_ and add `main`.
5. **Add the secrets and variables** from [Configuration](#configuration). The private key goes into `DEPLOY_SSH_KEY`; then delete the local copy.
6. **Push to `main`** (or re-run the latest workflow from the Actions tab). The deploy copies the files, pulls the images and starts the stack. The packages are linked to this public repository and public too, so the server pulls them without logging in. If the repository is ever made private, the packages become private with it, and the server needs `docker login ghcr.io` with a token that has `read:packages`.
7. Optionally, load the demo data once (`dc --profile tools run --rm seed` on the server) and add the nightly reset.

## Notes

- Auth cookies are `Secure` in production, so the app must be served over HTTPS.
- Ports 80 and 443 (TCP) and 443 (UDP) must be reachable for the ACME challenge and HTTP/3. Postgres is never published.
- Without a domain, `<ip>.sslip.io` works as the host (`WEB_ORIGIN=https://<ip>.sslip.io`) and still gets a valid certificate.
- To build and run the same stack on your own machine, use `npm run prod:local:up` (see the README).

## Analytics

Visits and a few auth events go to Umami Cloud (cloud.umami.is); nothing is self-hosted.

- The script and its public website id are in `apps/web/index.html`.
- `docker/caddy/Caddyfile` allows `cloud.umami.is` (script) and `api-gateway.umami.dev` (events) in the CSP. Change both together if the Umami hosts change.
- Custom events (`login`, `login-failed`, `logout`, `session-expired`) go through `trackEvent` in `apps/web/src/shared/utils/track-event.ts`. It does nothing when the script is blocked.
- User ids and emails are not sent.
