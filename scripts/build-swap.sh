#!/bin/bash
# build-swap.sh — build Next.js ke folder cadangan selagi aplikasi tetap jalan,
# lalu pindah ke build baru dengan satu restart PM2 (±5–10 detik).
# Tidak menjalankan git / npm install / migrate — hanya build + ganti folder aktif.
set -u
CWD="/var/www/kas-proyek"
APP="kas-proyek"
LOCK="/tmp/kas-proyek-build.lock"
MIN_AVAIL_MB="${MIN_AVAIL_MB:-1300}"
# Heap lebih besar → webpack jarang swap; 4 GB VPS masih aman dengan app lama hidup.
NODE_HEAP_MB="${NODE_HEAP_MB:-2048}"
PRISMA_STAMP="/tmp/kas-proyek-prisma.sha"
cd "$CWD" || { echo "[build-swap][ERROR] cd gagal $CWD"; exit 2; }

log() { echo "[build-swap][$(date +%H:%M:%S)] $*"; }
START_EPOCH="$(date +%s)"

# Server Action ID harus stabil antar build-swap (hindari failed-to-find-server-action).
if [ -f ./.env ]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
fi
if [ -z "${NEXT_SERVER_ACTIONS_ENCRYPTION_KEY:-}" ]; then
  log "ERROR: NEXT_SERVER_ACTIONS_ENCRYPTION_KEY kosong di .env — batal build."
  log "Tambah kunci tetap (base64 32 byte), contoh: openssl rand -base64 32"
  exit 8
fi


exec 9>"$LOCK"
if ! flock -n 9; then
  log "ERROR: build lain sedang berjalan."
  exit 3
fi

AVAIL_MB="$(awk '/MemAvailable/ {print int($2/1024)}' /proc/meminfo)"
if [ "$AVAIL_MB" -lt "$MIN_AVAIL_MB" ]; then
  log "ERROR: RAM tersedia ${AVAIL_MB} MB < ${MIN_AVAIL_MB} MB — batal, aplikasi tidak disentuh."
  exit 4
fi

# Nginx menyajikan /_next/static langsung dari .next/static — folder itu tidak pernah
# dihapus; build bergantian di .next-alt / .next-alt2 lalu static-nya disalin ke sana.
ACTIVE=".next"
if [ -f ./.next-active ]; then
  CANDIDATE="$(tr -d '[:space:]' < ./.next-active)"
  if { [ "$CANDIDATE" = ".next-alt" ] || [ "$CANDIDATE" = ".next-alt2" ]; } && [ -f "./$CANDIDATE/BUILD_ID" ]; then
    ACTIVE="$CANDIDATE"
  fi
fi
if [ "$ACTIVE" = ".next-alt" ]; then TARGET=".next-alt2"; else TARGET=".next-alt"; fi
log "aktif: $ACTIVE · build ke: $TARGET · RAM tersedia ${AVAIL_MB} MB · heap ${NODE_HEAP_MB} MB"

# next build menulis ulang next-env.d.ts / tsconfig.json sesuai distDir — simpan & kembalikan
cp next-env.d.ts /tmp/kas-next-env.d.ts.bak
cp tsconfig.json /tmp/kas-tsconfig.json.bak
restore_files() {
  cp /tmp/kas-next-env.d.ts.bak next-env.d.ts
  cp /tmp/kas-tsconfig.json.bak tsconfig.json
}

# Pertahankan cache webpack/Next antar build (hapus artefak lain saja).
mkdir -p "./$TARGET/cache"
CACHE_BACKUP="/tmp/kas-next-cache-${TARGET##*.}"
rm -rf "$CACHE_BACKUP"
if [ -d "./$TARGET/cache" ]; then
  mv "./$TARGET/cache" "$CACHE_BACKUP"
fi
rm -rf "./$TARGET"
mkdir -p "./$TARGET"
if [ -d "$CACHE_BACKUP" ]; then
  mv "$CACHE_BACKUP" "./$TARGET/cache"
  log "cache Next dipulihkan di $TARGET/cache"
else
  mkdir -p "./$TARGET/cache"
fi

# prisma generate hanya jika schema berubah
PRISMA_HASH="$(
  {
    cat prisma/schema.prisma 2>/dev/null
    cat prisma.config.ts 2>/dev/null
  } | sha256sum | awk '{print $1}'
)"
NEED_PRISMA=1
if [ -f "$PRISMA_STAMP" ] && [ "$(cat "$PRISMA_STAMP")" = "$PRISMA_HASH" ] \
  && [ -d lib/generated/prisma ]; then
  NEED_PRISMA=0
  log "prisma generate dilewati (schema tidak berubah)"
fi

BUILD_LOG="/tmp/kas-proyek-build-swap.log"
log "build dimulai (log: $BUILD_LOG)…"
BUILD_OK=0
if [ "$NEED_PRISMA" = 1 ]; then
  if NEXT_DIST_DIR="$TARGET" NODE_OPTIONS="--max-old-space-size=${NODE_HEAP_MB}" \
    npm run build > "$BUILD_LOG" 2>&1; then
    echo "$PRISMA_HASH" > "$PRISMA_STAMP"
    BUILD_OK=1
  fi
else
  if NEXT_DIST_DIR="$TARGET" NODE_OPTIONS="--max-old-space-size=${NODE_HEAP_MB}" \
    npm run build:app > "$BUILD_LOG" 2>&1; then
    BUILD_OK=1
  fi
fi

if [ "$BUILD_OK" != 1 ]; then
  restore_files
  log "ERROR: build gagal — aplikasi lama tetap jalan. Lihat $BUILD_LOG"
  tail -20 "$BUILD_LOG"
  exit 5
fi
restore_files

if [ ! -f "./$TARGET/BUILD_ID" ]; then
  log "ERROR: $TARGET/BUILD_ID tidak ada — batal pindah."
  exit 6
fi

check_login() {
  for _ in $(seq 1 30); do
    code="$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3000/login || true)"
    if [ "$code" = "200" ]; then return 0; fi
    sleep 1
  done
  return 1
}

# Timpa penuh agar nginx (/_next/static → .next/static) selalu cocok dengan
# build aktif. --update=none dulu meninggalkan file usang / hash campur.
rm -rf ./.next/static
mkdir -p ./.next/static
if ! cp -a "./$TARGET/static/." ./.next/static/; then
  log "ERROR: gagal menyalin aset statis ke .next/static — batal pindah."
  exit 6
fi

echo "$TARGET" > ./.next-active
log "pindah ke $TARGET — restart $APP…"
env -u NEXT_DIST_DIR pm2 restart "$APP" > /dev/null
if check_login; then
  ELAPSED=$(( $(date +%s) - START_EPOCH ))
  log "SELESAI — $TARGET aktif (BUILD_ID $(cat "./$TARGET/BUILD_ID")). Cadangan: $ACTIVE · durasi ${ELAPSED}s"
  exit 0
fi

log "ERROR: /login tidak 200 setelah restart — kembali ke $ACTIVE"
echo "$ACTIVE" > ./.next-active
env -u NEXT_DIST_DIR pm2 restart "$APP" > /dev/null
if check_login; then
  log "Rollback berhasil — $ACTIVE aktif kembali."
else
  log "ERROR: rollback juga gagal — periksa pm2 logs $APP"
fi
exit 7
