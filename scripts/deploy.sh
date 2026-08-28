#!/bin/bash
# deploy.sh — Deploy aman Kas Proyek di VPS (hindari 502 & OOM saat build)
# Pemakaian: bash scripts/deploy.sh [branch]   (default: main)
set -e
CWD="/var/www/kas-proyek"
cd "$CWD"
BRANCH="${1:-main}"

# Batasi heap build agar tidak menghabiskan RAM VPS 2GB
export NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=1024}"

echo "[deploy] 1/7 Stop app (downtime mulai)..."
pm2 stop kas-proyek || true

echo "[deploy] 2/7 Sync kode dari origin/$BRANCH..."
git fetch origin
git checkout "$BRANCH" 2>/dev/null || git checkout -b "$BRANCH" "origin/$BRANCH"
git reset --hard "origin/$BRANCH"

echo "[deploy] 3/7 Install dependencies..."
npm install --no-audit --no-fund

echo "[deploy] 4/7 Prisma generate + migrate deploy..."
npx prisma generate
npx prisma migrate deploy || echo "[deploy][WARN] migrate deploy gagal/dilewati"

echo "[deploy] 5/7 Next.js production build..."
npm run build

echo "[deploy] 6/7 Start app (downtime selesai)..."
pm2 restart kas-proyek --update-env 2>/dev/null || pm2 start ecosystem.config.cjs

echo "[deploy] 7/7 pm2 save..."
pm2 save
pm2 ls
echo "[deploy] SELESAI — https://www.hafitproyek.online"