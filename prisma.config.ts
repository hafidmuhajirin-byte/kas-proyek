import "dotenv/config";
import { defineConfig, env } from "prisma/config";

const rawUrl = env("DATABASE_URL") ?? "";
const sep = rawUrl.includes("?") ? "&" : "?";
const withPool = `${rawUrl}${sep}connection_limit=30&pool_timeout=8`;

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: withPool,
  },
});
