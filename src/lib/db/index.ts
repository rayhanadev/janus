import { drizzle } from "drizzle-orm/neon-serverless";
import { env } from "@/env";

import { accounts } from "./schema/accounts";
import { apikeys } from "./schema/apikeys";
import { sessions } from "./schema/sessions";
import { users } from "./schema/users";
import { verifications } from "./schema/verifications";

export const db = drizzle(env.DATABASE_URL, {
    schema: {
        accounts,
        apikeys,
        sessions,
        users,
        verifications,
    },
});
