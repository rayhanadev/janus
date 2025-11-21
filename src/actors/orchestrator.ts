import { JSONGraph } from "@/lib/dag";
import { TaskMetadata } from "@/workflows/ingest";
import { ActionContextOf, actor, InitContext } from "rivetkit";

export type TaskStatus =
    | "idle"
    | "ready"
    | "running"
    | "awaiting_conversation"
    | "retry_wait"
    | "completed"
    | "failed";

export type TaskState = {
    status: TaskStatus;
    result?: any;
    error?: string;
    subagentId?: string;
    startedAt?: number;
    completedAt?: number;
    retryAt?: number;
    attempts?: number;
};

export type OrchestratorState = {
    userId: string;
    graph: JSONGraph<string, TaskMetadata>;
    status: Record<string, TaskState>;
};

export const orchestrator = actor({
    createState: (
        c: InitContext,
        input: { userId: string; graph: JSONGraph<string, TaskMetadata> },
    ): OrchestratorState => {
        const status: Record<string, TaskState> = {};

        for (const node of input.graph.nodes) {
            let initialStatus: TaskStatus = "idle";
            if (node.metadata.state === "done") {
                initialStatus = "completed";
            } else if (node.metadata.state === "failed") {
                initialStatus = "failed";
            }

            status[node.id] = {
                status: initialStatus,
                attempts: 0,
            };
        }

        return {
            userId: input.userId,
            graph: input.graph,
            status,
        };
    },

    vars: {
        parents: new Map<string, string[]>(),
        children: new Map<string, string[]>(),
    },

    onStart: async (c) => {
        const { nodes, edges } = c.state.graph;
        c.vars.parents = new Map();
        c.vars.children = new Map();

        for (const node of nodes) {
            c.vars.parents.set(node.id, []);
            c.vars.children.set(node.id, []);
        }

        for (const [from, to] of edges) {
            c.vars.children.get(from)?.push(to);
            c.vars.parents.get(to)?.push(from);
        }

        console.log(`orchestrator started for user ${c.state.userId}`);
        // @ts-expect-error: type signatures are sufficiently close
        // but fail to alias due to a private property
        executeAllReadyTasks(c);
    },

    actions: {
        taskCompleted: async (c, taskId: string, result?: any) => {
            const task = c.state.status[taskId];
            if (!task) return;

            task.status = "completed";
            task.completedAt = Date.now();
            task.result = result;

            console.log(`Task ${taskId} completed`);

            if (taskId === "sink") {
                onWorkflowFinished(c);
                return;
            }

            // Efficiently check only children
            const children = c.vars.children.get(taskId) || [];
            for (const childId of children) {
                const childStatus = c.state.status[childId]?.status;
                if (childStatus === "idle") {
                    const ready = isTaskReady(c, childId);
                    if (ready) {
                        executeTask(c, childId);
                    }
                }
            }
        },

        taskFailed: async (c, taskId: string, error?: string) => {
            const task = c.state.status[taskId];
            if (!task) return;

            task.status = "failed";
            task.error = error;
            console.error(`Task ${taskId} failed: ${error}`);
            // TODO: Implement retry logic or workflow failure
        },

        taskScheduleRetry: async (c) => {
            // Placeholder for retry scheduling
        },
    },
});

function isTaskReady(c: ActionContextOf<typeof orchestrator>, taskId: string) {
    const { status } = c.state;

    const parentIds = c.vars.parents.get(taskId) || [];

    const allParentsCompleted = parentIds.every(
        (pId) => status[pId]?.status === "completed",
    );

    return allParentsCompleted;
}

function executeTask(c: ActionContextOf<typeof orchestrator>, taskId: string) {
    const task = c.state.status[taskId];
    if (!task) return;

    if (task.status === "running" || task.status === "completed") {
        return;
    }

    task.status = "running";
    task.startedAt = Date.now();
    task.attempts = (task.attempts || 0) + 1;

    console.log(`Executing task ${taskId}`);

    // STUB: Call subagents here
    // const client = c.client<typeof registry>();
    // ...
}

function executeAllReadyTasks(c: ActionContextOf<typeof orchestrator>) {
    const { graph, status } = c.state;

    // Find all tasks that are idle and ready
    const tasksToExecute: string[] = [];

    for (const node of graph.nodes) {
        const tState = status[node.id];
        if (tState?.status === "idle") {
            const ready = isTaskReady(c, node.id);
            if (ready) {
                tasksToExecute.push(node.id);
            }
        }
    }

    for (const taskId of tasksToExecute) {
        executeTask(c, taskId);
    }
}

function onWorkflowFinished(c: ActionContextOf<typeof orchestrator>) {
    console.log(`Workflow for user ${c.state.userId} finished!`);
    // TODO: Send notification
}
