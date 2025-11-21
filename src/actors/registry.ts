import { setup } from "rivetkit";

import { orchestrator } from "./orchestrator";

export const registry = setup({
    use: { orchestrator },
});
