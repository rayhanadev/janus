import { setup } from "rivetkit";

import { orchestrator } from "./orchestrator";

import { calendarAgent } from "@/agents/calendar";
import { emailAgent } from "@/agents/email";

export const registry = setup({
    use: {
        orchestrator,
        calendarAgent,
        emailAgent,
    },
});
