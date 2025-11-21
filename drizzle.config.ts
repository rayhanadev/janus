import { env } from "@/env";
import { defineConfig } from "drizzle-kit";

export default defineConfig({
    out: "./migrations",
    dialect: "postgresql",
    schema: "./src/lib/db/schema",
    dbCredentials: {
        url: env.DATABASE_URL,
    },
});
