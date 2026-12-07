#!/bin/sh
# One-time setup on the NAS: creates the two encryption keys and a .env file.
# Run from the Growing-Rose folder: sh deploy/setup.sh
set -eu
cd "$(dirname "$0")/.."

if [ -e secrets/data_key ] || [ -e secrets/backup_key ]; then
  echo "secrets/ already has keys. Not overwriting them: losing a key means losing access to data or backups."
  exit 1
fi

mkdir -p secrets
umask 077
# 32 random bytes, base64. Uses openssl if present, otherwise /dev/urandom.
gen() { if command -v openssl >/dev/null 2>&1; then openssl rand -base64 32; else head -c 32 /dev/urandom | base64; fi; }
gen > secrets/data_key
gen > secrets/backup_key
# The app runs as user 1000 inside its container and must be able to read the keys.
chown 1000:1000 secrets/data_key secrets/backup_key 2>/dev/null || {
  echo "Could not change key ownership to user 1000. Run this script with sudo, or the app will not start."
}
chmod 600 secrets/data_key secrets/backup_key

[ -e .env ] || cp .env.example .env

cat <<MSG
Keys created in secrets/.

IMPORTANT: copy secrets/backup_key somewhere safe and separate from the NAS
(for example a password manager). Without it, backups cannot be restored.

Next: edit .env (Tailscale auth key and tailnet name), then run:
  docker compose up -d --build
MSG
