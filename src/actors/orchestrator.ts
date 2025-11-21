import { JSONGraph } from "@/lib/dag";
import { TaskMetadata } from "@/workflows/ingest";
import { actor } from "rivetkit";

export const orchestrator = actor({
    state: {},
    actions: {
        async handoff(c, graph: JSONGraph<string, TaskMetadata>) {
            console.log(JSON.stringify(graph));
        },
    },
});
