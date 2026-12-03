#!/bin/bash
# start-prod.sh — Kas Proyek (PM2 entrypoint)
# Start Next.js production TANPA build ulang di setiap restart.
# Build hanya dijalankan jika .next/BUILD_ID tidak ada (fallback).
set -u
CWD="/var/www/kas-proyek"
cd "$CWD" || { echo "[start-prod][ERROR] cd fail $CWD"; exit 2; }

export NODE_ENV="production"
export NEXT_TELEMETRY_DISABLED="1"
export PORT="${PORT:-3000}"
export JITI_CACHE_DIR="/tmp/jiti-cache-prod"
export npm_config_cache="/tmp/npm-cache-prod"
export TMPDIR="/tmp"
mkdir -p "$JITI_CACHE_DIR" "$npm_config_cache"

# Muat env runtime (DATABASE_URL, AUTH_SECRET, dst.) — next start juga membaca .env sendiri
if [ -f ./.env ]; then
  set -a
  . ./.env
  set +a
fi

if [ ! -f ./.next/BUILD_ID ]; then
  echo "[start-prod][WARN] .next/BUILD_ID hilang -> fallback build sekali (harusnya build via scripts/deploy.sh)"
  npx prisma generate || true
  npm run build || { echo "[start-prod][ERROR] build fallback gagal"; exit 1; }
fi

echo "[start-prod][$(date +%H:%M:%S)] BUILD_ID=$(cat ./.next/BUILD_ID 2>/dev/null) -> next start :$PORT"
exec ./node_modules/next/dist/bin/next start -p "$PORT"