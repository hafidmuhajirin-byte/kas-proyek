/**
 * PM2 — Kas Proyek (MySQL)
 *
 * Start:  pm2 start ecosystem.config.cjs
 * Reload: pm2 reload kas-proyek
 */
module.exports = {
  apps: [
    {
      name: "kas-proyek",
      cwd: __dirname,
      script: "/tmp/wrapper-kas-proyek.sh",
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      max_memory_restart: "512M",
      env: {
        NODE_ENV: "production",
      },
    },
  ],
};
