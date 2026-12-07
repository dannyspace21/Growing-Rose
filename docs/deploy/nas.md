# Install Red Mist on your NAS

Written for the UGREEN DH2300 (an 8-core Rockchip ARM chip). It works the same on any NAS or computer that runs Docker. The image builds for both ARM and Intel/AMD, so you don't have to pick.

You don't need an account, a domain name or any setup file.

## 1. Install (three commands)

You need the **Docker** app on the NAS (UGOS App Center) and a way to open a terminal on it (turn on SSH in the NAS settings, then connect from your computer).

```sh
git clone https://github.com/dannyspace21/red-mist.git
cd red-mist
sudo docker compose up -d
```

The first run builds the app on the NAS. Expect several minutes, and up to ten or more on a NAS. When it finishes, open this in a browser on any device on your home network:

```
http://<your NAS's address>:8081
```

You'll find the NAS's address in its settings or on your router, for example `http://192.168.1.50:8081`. That's it: you're in, and you can start logging. Add it to your phone's home screen from the browser's share menu to use it like an app.

No `git` on the NAS? On your computer, download the repository as a ZIP from GitHub (green **Code** button → **Download ZIP**), copy the folder to the NAS, and run the last command inside it.

## 2. Keep your keys safe (important, 1 minute)

On first start the app made two secret keys and stored them in their own Docker volume, apart from your data and your backups. They are what keeps your data unreadable if someone copies the NAS disk or a backup.

Print them once and save them in a password manager:

```sh
sudo docker compose exec growing-rose node server/dist/cli.js show-keys
```

**If you lose the keys and the NAS fails, your data and backups cannot be recovered, by anyone.** With the keys and a backup file you can restore on a new device (see "Restore" below).

## 3. Who can open it?

By default there is **no sign-in**: anyone who can reach that address can open the app and see your data. That's fine on a home network where you trust everyone connected, but don't expose port 8081 to the internet.

Two ways to make it private, both optional:

- **Sign-in with a passkey** (fingerprint, face or PIN). Open **Settings → Privacy and sign-in → Turn on sign-in**. Passkeys only work on a secure (HTTPS) address, which the plain address above isn't. Use the Tailscale option below to get one. You can turn sign-in off again from Settings.
- **Reach it from anywhere, privately, over Tailscale.** See section 6.

## 4. Backups

- An encrypted backup is made every day, and before any database upgrade. Backups older than 30 days are deleted (change this with `BACKUP_RETENTION_DAYS`).
- They are in the `backups` Docker volume by default. To keep them in a normal NAS folder instead (easier to copy elsewhere), create the folder and tell the app about it:

  ```sh
  sudo mkdir -p /volume1/backups/growing-rose
  sudo chown 1000:1000 /volume1/backups/growing-rose
  sudo chmod 700 /volume1/backups/growing-rose
  echo "BACKUP_PATH=/volume1/backups/growing-rose" > .env
  sudo docker compose up -d
  ```

- Back up now, or list backups:

  ```sh
  sudo docker compose exec growing-rose node server/dist/cli.js backup-now
  sudo docker compose exec growing-rose node server/dist/cli.js list-backups
  ```

### Restore

```sh
sudo docker compose stop growing-rose
sudo docker compose run --rm --no-deps growing-rose node server/dist/cli.js restore /backups/growing-rose-YYYYMMDDTHHMMSSZ.grbk --force
sudo docker compose up -d
```

This replaces the current data. First it saves the current data as a new backup, so you can undo a wrong restore. On a new device, set the saved keys first: put `DATA_KEY=...` and `BACKUP_KEY=...` (the lines printed by `show-keys`) in `.env`, then start the app and restore.

## 5. Update

**From the app (easiest):** open **Settings → Updates** and press **Check for updates**. If there is a new version, press **Update now**. The new version is built while Red Mist keeps running, then it restarts for about a minute and the page reloads. Your data is kept, and database upgrades run automatically after a fresh backup. If the build fails, the old version keeps running.

This works through a small helper container called `updater`, started by `docker compose up -d` together with the app. To be clear about what it is:

- It contacts GitHub only when you press **Check**. Red Mist never updates by itself.
- It has access to Docker on the NAS (it needs that to rebuild the app), and to the project folder. Only an admin of the app can use it. It does not see your data or keys.
- Don't want it? Run `sudo docker compose rm -sf updater`, or delete the `updater` service from `docker-compose.yml`. The app works the same, and you can update from a terminal instead.

**From a terminal:**

```sh
cd red-mist
git pull
sudo docker compose up -d --build
```

If you installed before the in-app updater existed, run the terminal commands once to get it.

## 6. Private HTTPS from anywhere with Tailscale (optional)

Tailscale makes a private network between your phone, laptop and NAS. Nothing is opened on your router, and Tailscale gives the app a real HTTPS address that passkeys need.

1. Make a free account at tailscale.com and install the Tailscale app on your phone and computer.
2. In the Tailscale admin console:
   - **DNS** page: turn on **MagicDNS** and **HTTPS Certificates**, and note your tailnet name (like `tail1a2b3c.ts.net`).
   - **Settings → Keys**: generate an **auth key** (starts with `tskey-auth-`).
3. On the NAS, in the red-mist folder:

   ```sh
   sudo docker compose down
   cp .env.example .env
   nano .env        # set TS_AUTHKEY and TS_TAILNET (remove the # in front of them)
   sudo docker compose -f docker-compose.tailscale.yml up -d --build
   ```

4. Open `https://growing-rose.<your tailnet name>` on any device signed in to your Tailscale. Your data is still there: this setup uses the same storage.

From then on, use `-f docker-compose.tailscale.yml` with every `docker compose` command (or set `COMPOSE_FILE=docker-compose.tailscale.yml` in `.env`). To go back to the simple setup, run `docker compose -f docker-compose.tailscale.yml down` and then `docker compose up -d`.

## Troubleshooting

| Problem | What to try |
| --- | --- |
| The page doesn't load | Check the container: `sudo docker compose ps`, then `sudo docker compose logs growing-rose`. Make sure you use `http://` and port `8081`. |
| Port 8081 is already used | Put `PORT=8082` (or any free port) in `.env` and run `sudo docker compose up -d` again. |
| "Passkeys need a secure (HTTPS) address" | Normal on the plain address. Use the Tailscale setup (section 6). |
| Error about the `keys` folder when starting | Run `sudo docker compose down` and `sudo docker compose up -d`. If you set `BACKUP_PATH`, that folder must be owned by user 1000. |
| The build is slow | Normal on a NAS the first time. Later updates are faster. |

## Removing everything

`sudo docker compose down` stops it and keeps your data. `sudo docker compose down -v` also **deletes all data, backups and keys**. You can also delete just your logged data from **Settings → Delete my account and data**.

## Installed before the rename?

The project used to be called Growing Rose, and its folder may still be named `Growing-Rose`. Nothing needs to change: updates and your data work as before. Keep using that folder name in the commands above.
