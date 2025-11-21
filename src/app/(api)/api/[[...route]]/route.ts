import { Hono } from "hono";
import { handle } from "hono/vercel";

import { router as upload } from "./upload";

const app = new Hono().basePath("/api");
app.route("/upload", upload);

export const GET = handle(app);
export const POST = handle(app);
