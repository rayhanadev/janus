import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { start } from "workflow/api";
import { ingest } from "@/workflows/ingest";
import { auth } from "@/lib/auth";
import * as z from "zod";

const router = new Hono();

export const UploadSchema = z.object({
    imageUrl: z.url().min(1).max(2048),
});

router.post("/", zValidator("json", UploadSchema), async (c) => {
    const authorization = c.req.header("Authorization");
    if (!authorization) {
        return c.text("Unauthorized", 401);
    }

    const token = authorization.split(" ")[1];

    const data = await auth.api.verifyApiKey({
        body: {
            key: token,
            permissions: {
                upload: ["write"],
            },
        },
    });

    if (!data.valid) {
        console.error("Invalid API key used");
        return c.text("Unauthorized", 401);
    }

    if (!data.key) {
        console.error("Invalid API key");
        return c.text("Internal server error", 500);
    }

    const userId = data.key.userId;
    const imageUrl = c.req.valid("json").imageUrl;

    const workflow = await start(ingest, [
        {
            userId,
            imageUrl,
        },
    ]);

    return c.json({
        status: "success",
        data: {
            id: workflow.runId,
        },
    });
});

export { router };
