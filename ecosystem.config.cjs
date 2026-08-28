/**
 * PM2 — Kas Proyek (MySQL)
 *
 * Start:  pm2 start ecosystem.config.cjs
 * Reload: pm2 reload kas-proyek
 *
 * CATATAN: script menunjuk wrapper permanen di repo (BUKAN /tmp).
 * Wrapper TIDAK membangun ulang; build hanya via scripts/deploy.sh.
 */
module.exports = {
  apps: [
    {
      name: "kas-proyek",
      cwd: __dirname,
      script: "scripts/start-prod.sh",
      interpreter: "/bin/bash",
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      max_memory_restart: "512M",
      max_restarts: 10,
      min_uptime: "30s",
      restart_delay: 3000,
      env: {
        NODE_ENV: "production",
      },
    },
  ],
};
