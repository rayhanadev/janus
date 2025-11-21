import { setup } from "rivetkit";

import { orchestrator } from "./actors";

export const registry = setup({
    use: { orchestrator },
});
