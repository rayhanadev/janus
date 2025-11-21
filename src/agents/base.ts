import { AppendRecord, S2, S2Stream } from "@s2-dev/streamstore";
import {
    Experimental_Agent as Agent,
    LanguageModel,
    stepCountIs,
    tool,
    ToolSet,
} from "ai";
import { encode } from "cbor2";
import { actor, InitContext } from "rivetkit";
import * as z from "zod";
import { env } from "@/env";

export type AgentState = {
    userId: string;
    taskId: string;
    workflowId: string;
    status:
        | "idle"
        | "running"
        | "paused"
        | "awaiting_human"
        | "completed"
        | "failed"
        | "aborted";
    result?: any;
    error?: string;
};

export type AgentConfig = {
    name: string;
    description: string;
    systemPrompt: string;
    model: LanguageModel;
    tools: ToolSet;
};

export type AgentVars = {
    unpause: (() => void) | null;
    abortController: AbortController | null;
    sink: S2Stream | null;
    config: AgentConfig;
};

export async function createAgent({
    name,
    description,
    systemPrompt,
    model,
    tools,
}: AgentConfig) {
    const agent = actor({
        createState: (
            c: InitContext,
            input: {
                userId: string;
                taskId: string;
                workflowId: string;
            },
        ): AgentState => {
            return {
                userId: input.userId,
                taskId: input.taskId,
                workflowId: input.workflowId,
                status: "idle",
            };
        },
        createVars: (c: InitContext, input): AgentVars => {
            return {
                unpause: null,
                abortController: null,
                sink: null,
                config: {
                    name,
                    description,
                    systemPrompt,
                    model,
                    tools,
                },
            };
        },
        onCreate: async (c) => {
            const s2 = new S2({
                accessToken: env.S2_ACCESS_TOKEN,
            });

            const basin = s2.basin("janus-agents-stream");
            const streamName = `${c.state.userId}-${c.state.workflowId}-${c.state.taskId}`;
            const sink = basin.stream(streamName);

            c.vars.sink = sink;
        },
        actions: {
            run: async (c, prompt: string) => {
                try {
                    const abortController = new AbortController();
                    c.vars.abortController = abortController;

                    if (!c.vars.sink) {
                        throw new Error("Sink not initialized");
                    }

                    const agent = new Agent({
                        model: c.vars.config.model,
                        system: c.vars.config.systemPrompt,
                        tools: {
                            ...c.vars.config.tools,
                            requestHumanAssistance: tool({
                                name: "requestHumanAssistance",
                                description:
                                    "Request clarifying questions from a human. This spawns a conversation subagent to handle the request, and returns a summary of the conversation.",
                                inputSchema: z.object({
                                    questions: z
                                        .array(z.string())
                                        .describe(
                                            "Questions to ask. One sentence maximum.",
                                        ),
                                }),
                                outputSchema: z
                                    .string()
                                    .describe(
                                        "Summary of the conversation between the subagent and the human.",
                                    ),
                                execute: async ({ questions }) => {
                                    // TODO(@rayhanadev): implement requestHumanAssistance tool
                                    return "Unimplemented.";
                                },
                            }),
                        },
                        onStepFinish: async (result) => {
                            if (c.state.status === "paused") {
                                await new Promise<void>((resolve) => {
                                    c.vars.unpause = resolve;
                                });
                            }
                        },
                        stopWhen: [stepCountIs(30)],
                        abortSignal: abortController.signal,
                    });

                    const result = agent.stream({
                        prompt,
                    });

                    const stream = result.toUIMessageStream();

                    for await (const message of stream) {
                        const binary = encode(message);
                        await c.vars.sink.append(AppendRecord.make(binary));
                    }

                    c.state.status = "completed";
                } catch (error: any) {
                    c.state.status = "failed";
                    c.state.error = error.message;
                }
            },
            pause: (c) => {
                c.state.status = "paused";
            },
            resume: (c) => {
                if (c.state.status !== "paused") {
                    throw new Error("Agent is not paused");
                }

                if (c.vars.unpause) {
                    c.vars.unpause();
                }

                c.state.status = "running";
            },
            reset: (c) => {
                c.state.status = "idle";
                c.state.result = undefined;
                c.state.error = undefined;
            },
            abort: (c) => {
                if (c.vars.abortController) {
                    c.vars.abortController.abort();
                }

                c.state.status = "aborted";
            },
        },
    });

    return agent;
}
