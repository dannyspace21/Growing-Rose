# Running Growing Rose on a UGREEN NAS with Tailscale

This guide sets up Growing Rose on a UGREEN NAS (written for the DH2300; any NAS that runs Docker Compose works the same way). When you finish:

- Growing Rose runs in Docker on the NAS.
- Only devices signed in to your Tailscale network (your "tailnet") can reach it. No port is opened on your router.
- It has a real HTTPS address such as `https://growing-rose.tail1a2b3c.ts.net`, which passkeys need.
- Your health data is encrypted on disk, and encrypted backups are made every day.

The NAS's CPU type doesn't matter: the image builds on Intel/AMD (amd64) and ARM (arm64).

## 1. Before you start

You need:

1. **Docker on the NAS.** In UGOS, install the **Docker** app from the App Center. You also need SSH access to the NAS (Control Panel → Terminal → enable SSH).
2. **A Tailscale account** (free at tailscale.com), with Tailscale installed and signed in on every phone or computer that will use Growing Rose.
3. **In the Tailscale admin console** (login.tailscale.com/admin):
   - **DNS** page: turn on **MagicDNS** and **HTTPS Certificates**. Note your **tailnet DNS name**, which looks like `tail1a2b3c.ts.net`.
   - **Settings → Keys**: generate an **auth key**. A one-off, non-ephemeral key is fine. Copy it; it starts with `tskey-auth-`.

## 2. Copy Growing Rose to the NAS

SSH into the NAS and choose a folder on a storage volume, for example `/volume1/docker/growing-rose`:

```sh
mkdir -p /volume1/docker && cd /volume1/docker
git clone https://github.com/dannyspace21/Growing-Rose.git growing-rose
cd growing-rose
```

If `git` isn't available on the NAS, download the repository as a ZIP on your computer, unzip it, and copy the folder to the NAS with the UGOS file manager.

## 3. Create the encryption keys

```sh
sudo sh deploy/setup.sh
```

This creates two random keys in `secrets/`, readable only by the app's user (uid 1000):

- `secrets/data_key` encrypts your health data in the database.
- `secrets/backup_key` encrypts the backups.

It also creates `.env` from `.env.example`. If keys already exist, the script stops rather than overwrite them.

> **Store a copy of both keys somewhere safe and away from the NAS**, for example in a password manager. Without `backup_key` the backups can't be restored, and without `data_key` the database can't be read. Nobody, including the developer, can recover them for you.

## 4. Fill in `.env`

Edit `.env` (for example `nano .env`):

```ini
TS_AUTHKEY=tskey-auth-...          # the auth key from step 1
TS_TAILNET=tail1a2b3c.ts.net       # your tailnet DNS name
TS_HOSTNAME=growing-rose           # the app will be at https://growing-rose.<tailnet>
BACKUP_RETENTION_DAYS=30
# BACKUP_PATH=/volume1/backups/growing-rose
```

**Optional, recommended:** keep backups in a separate shared folder, ideally on a different disk or one you replicate elsewhere. Create the folder, make it writable by uid 1000, and set `BACKUP_PATH`:

```sh
sudo mkdir -p /volume1/backups/growing-rose
sudo chown 1000:1000 /volume1/backups/growing-rose
sudo chmod 700 /volume1/backups/growing-rose
```

If you leave `BACKUP_PATH` unset, backups go to a Docker volume named `growing-rose_backups`.

## 5. Build and start

```sh
sudo docker compose up -d --build
```

The first build takes several minutes, because it also runs the test suite. A failed test stops the build. Check that it's running:

```sh
sudo docker compose ps          # app should become "healthy"
sudo docker compose logs -f app # Ctrl+C to stop following
```

The first time you open the address, Tailscale fetches the HTTPS certificate, which can take up to a minute.

## 6. First sign-in

1. On a device that's signed in to your tailnet, open `https://growing-rose.<your tailnet>`.
2. The first account created becomes the **admin**. Choose an account name and create a passkey.
3. **Save the 10 recovery codes** it shows you. Each one works once and is the only way back in if you lose all your passkeys.
4. To add another person, go to **Settings → Invite someone**. Give them the code; it works once and expires after 7 days. Each person's account is private: the admin can't see other people's data. They also need to be on your tailnet. You can [share the device](https://tailscale.com/kb/1084/sharing) with them from the Tailscale admin console.

## Backups

- An encrypted backup is made every 24 hours, and automatically before any database upgrade. Backups older than `BACKUP_RETENTION_DAYS` are deleted.
- Deleting an account removes its data from the live database immediately. Copies in older backups disappear when those backups expire.

Useful commands:

```sh
sudo docker compose exec app node server/dist/cli.js backup-now
sudo docker compose exec app node server/dist/cli.js list-backups
```

### Restoring a backup

```sh
sudo docker compose stop app
sudo docker compose run --rm --no-deps app node server/dist/cli.js restore /backups/growing-rose-YYYYMMDDTHHMMSSZ.grbk --force
sudo docker compose up -d
```

`--force` replaces the current database. First, the current database is saved as a new encrypted backup, so you can undo a restore of the wrong file. The restore needs the same `backup_key` that made the backup. If the backup is from an older version, the database is upgraded when the app starts.

To restore on a **new** NAS, copy the repository, your saved `secrets/` (both keys) and the backup file. Run the setup in steps 4–5, then the restore commands above.

## Updating

```sh
cd /volume1/docker/growing-rose
git pull
sudo docker compose up -d --build
```

Database upgrades run automatically at start-up, after a fresh backup.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| The address doesn't load | The device isn't connected to Tailscale, or MagicDNS is off. |
| Certificate warning or HTTPS error | **HTTPS Certificates** is off in the Tailscale DNS settings. Wait a minute after turning it on. |
| "Passkey" errors | Open the exact `https://growing-rose.<tailnet>` address, not the NAS IP. Passkeys are tied to that name. |
| `app` keeps restarting | Run `sudo docker compose logs app`. A message about a key means `secrets/` is missing or unreadable: the key files must be owned by uid 1000. |
| Backup errors in the logs | `BACKUP_PATH` isn't writable by uid 1000 (see step 4). |

## What this setup does and doesn't protect

- **Protects:** the database file and backups are unreadable without the keys. Copying the NAS disk or the Docker volume alone doesn't expose your data. Nothing is reachable from the internet.
- **Doesn't protect:** anyone with administrator access to the NAS while it's running can read the keys, and so the data. End-to-end encryption, where only your devices hold the key, is a planned later option (decision D1 in the proposal).
