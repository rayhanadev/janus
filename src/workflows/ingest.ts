import { createClient } from "rivetkit/client";
import * as z from "zod";
import { getWorkflowMetadata } from "workflow";
import { ocr } from "@/agents/utils/ocr";
import { DAG, JSONGraph } from "@/lib/dag";
import type { registry } from "@/actors/registry";
import { env } from "@/env";

type TaskState =
    | "idle"
    | "running"
    | "needs_review"
    | "retry_wait"
    | "done"
    | "failed";

export type TaskMetadata = {
    type: "email" | "calendar" | "root" | "sink";
    text: string;
    state: TaskState;
};

export async function ingest({
    userId,
    imageUrl,
}: {
    userId: string;
    imageUrl: string;
}) {
    "use workflow";

    const tasks = await extractTasksFromImage(imageUrl);
    const graph = await convertTaskListToDag(tasks);

    const metadata = getWorkflowMetadata();
    const workflowId = metadata.workflowRunId;

    await handoffToOrchestrationAgent({
        userId,
        workflowId,
        graph,
    });

    return { success: true };
}

const INGEST_OCR_PROMPT = `Please analyze the provided image and extract all tasks along with their relationships. For each task you identify, include:

* **ID**
* **Type** (e.g., task, subtask, milestone, etc.)
* **Text/Label**
* **Completion Status**
* **Dependencies** – tasks that must be finished before this task can begin
* **Parent Relationships** – explicit hierarchical relationships shown in the image

Return the results in a structured format.`;

const Task = z.object({
    id: z.string(),
    type: z.enum(["email", "calendar"]),
    text: z.string(),
    completed: z.boolean().default(false),
    dependsOn: z
        .array(z.string())
        .optional()
        .describe("IDs of tasks that must be completed before this task"),
    parents: z
        .array(z.string())
        .optional()
        .describe("IDs of explicitly mentioned parent tasks"),
});

type Task = z.infer<typeof Task>;

async function extractTasksFromImage(imageUrl: string) {
    "use step";

    const result = await ocr({
        imageUrl,
        prompt: INGEST_OCR_PROMPT,
        schema: z.object({
            tasks: z.array(Task),
        }),
    });

    if (!result.object.tasks) {
        throw new Error("No tasks found");
    }

    return result.object.tasks;
}

async function convertTaskListToDag(tasks: Task[]) {
    "use step";

    const dag = new DAG<string, TaskMetadata>();

    dag.addNode("root", { type: "root", text: "", state: "done" });
    dag.addNode("sink", { type: "sink", text: "", state: "idle" });

    const taskIds = new Set(tasks.map((t) => t.id));

    for (const task of tasks) {
        dag.addNode(task.id, {
            type: task.type,
            text: task.text,
            state: task.completed ? "done" : "idle",
        });

        if (task.dependsOn) {
            for (const depId of task.dependsOn) {
                if (taskIds.has(depId)) {
                    dag.addEdge(depId, task.id);
                }
            }
        }

        if (task.parents) {
            for (const parentId of task.parents) {
                if (taskIds.has(parentId)) {
                    dag.addEdge(parentId, task.id);
                }
            }
        }
    }

    const roots = dag.getRoots().filter((id) => id !== "root" && id !== "sink");

    for (const rootId of roots) {
        dag.addEdge("root", rootId);
    }

    const leaves = dag
        .getLeaves()
        .filter((id) => id !== "root" && id !== "sink");

    for (const leafId of leaves) {
        dag.addEdge(leafId, "sink");
    }

    return dag.toJSON();
}

async function handoffToOrchestrationAgent({
    userId,
    workflowId,
    graph,
}: {
    userId: string;
    workflowId: string;
    graph: JSONGraph<string, TaskMetadata>;
}) {
    "use step";
    const client = createClient<typeof registry>(env.BETTER_AUTH_URL);
    const orchestrator = await client.orchestrator.create(workflowId, {
        input: {
            graph,
            userId,
        },
    });
}
