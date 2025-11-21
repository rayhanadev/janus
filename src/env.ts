import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

export const env = createEnv({
    server: {
        AI_GATEWAY_API_KEY: z.string().min(1),
        BETTER_AUTH_SECRET: z.string().min(1),
        BETTER_AUTH_URL: z.url(),
        DATABASE_URL: z.url(),
        DISCORD_CLIENT_ID: z.string().min(1),
        DISCORD_CLIENT_SECRET: z.string().min(1),
        GOOGLE_CLIENT_ID: z.string().min(1),
        GOOGLE_CLIENT_SECRET: z.string().min(1),
        MICROSOFT_CLIENT_ID: z.string().min(1),
        MICROSOFT_CLIENT_SECRET: z.string().min(1),
        NODE_ENV: z.string().default("development"),
        REDIS_URL: z.url(),
        S2_ACCESS_TOKEN: z.string().min(1),
        SUPERMEMORY_API_KEY: z.string().min(1),
    },
    client: {
        NEXT_PUBLIC_RIVET_ENDPOINT: z.url(),
        NEXT_PUBLIC_RIVET_TOKEN: z.string().min(1),
        NEXT_PUBLIC_RIVET_NAMESPACE: z.string().min(1),
    },
    runtimeEnv: {
        AI_GATEWAY_API_KEY: process.env.AI_GATEWAY_API_KEY,
        BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
        BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
        DATABASE_URL: process.env.DATABASE_URL,
        DISCORD_CLIENT_ID: process.env.DISCORD_CLIENT_ID,
        DISCORD_CLIENT_SECRET: process.env.DISCORD_CLIENT_SECRET,
        GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
        GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
        MICROSOFT_CLIENT_ID: process.env.MICROSOFT_CLIENT_ID,
        MICROSOFT_CLIENT_SECRET: process.env.MICROSOFT_CLIENT_SECRET,
        NEXT_PUBLIC_RIVET_ENDPOINT: process.env.NEXT_PUBLIC_RIVET_ENDPOINT,
        NEXT_PUBLIC_RIVET_TOKEN: process.env.NEXT_PUBLIC_RIVET_TOKEN,
        NEXT_PUBLIC_RIVET_NAMESPACE: process.env.NEXT_PUBLIC_RIVET_NAMESPACE,
        NODE_ENV: process.env.NODE_ENV,
        REDIS_URL: process.env.REDIS_URL,
    },
});
