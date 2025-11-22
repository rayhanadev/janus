import { AppendRecord, S2, S2Stream } from "@s2-dev/streamstore";
import {
    Experimental_Agent as Agent,
    LanguageModel,
    ModelMessage,
    smoothStream,
    stepCountIs,
    streamText,
    tool,
    ToolSet,
} from "ai";
import { encode } from "cbor2";
import { ActionContextOf, actor, InitContext } from "rivetkit";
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
        | "awaiting_human_lock"
        | "completed"
        | "failed"
        | "aborted";
    messages: ModelMessage[];
    stepCount: number;
    pendingHumanRequest: {
        questions: string[];
        createdAt: string;
    } | null;
    result?: any;
    error?: string;
};

export type AgentConfig = {
    name: string;
    description: string;
    systemPrompt: string;
    model: LanguageModel;
    createTools: (accessToken: string) => ToolSet;
};

export type AgentVars = {
    unpause: (() => void) | null;
    abortController: AbortController | null;
    sink: S2Stream | null;
    config: AgentConfig;
    accessToken: string | null;
};

export async function createAgent({
    name,
    description,
    systemPrompt,
    model,
    createTools,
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
                messages: [],
                stepCount: 0,
                pendingHumanRequest: null,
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
                    createTools,
                },
                accessToken: null,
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
            start: async (c, prompt: string, accessToken: string) => {
                if (c.state.status !== "idle") {
                    throw new Error("Agent is already running");
                }

                c.vars.accessToken = accessToken;

                c.state.messages = [
                    { role: "system", content: c.vars.config.systemPrompt },
                    { role: "user", content: prompt },
                ];
                c.state.stepCount = 0;
                c.state.status = "running";
                await step(c);
            },
            step: async (c) => {
                await step(c);
            },
            pause: async (c) => {
                if (
                    c.state.status === "running" ||
                    c.state.status === "awaiting_human_lock"
                ) {
                    c.state.status = "paused";
                    c.vars.abortController?.abort();
                }
            },
            resume: async (c) => {
                if (c.state.status === "paused") {
                    c.state.status = "running";
                    await step(c);
                }
            },
            reset: (c) => {
                c.vars.abortController?.abort();

                c.state.messages = [];
                c.state.stepCount = 0;
                c.state.status = "idle";
                c.state.pendingHumanRequest = null;
            },
            abort: (c) => {
                c.vars.abortController?.abort();
                c.state.status = "aborted";
            },
        },
    });

    async function step(c: ActionContextOf<typeof agent>) {
        if (c.state.status !== "running") return;
        if (c.vars.abortController?.signal.aborted) return;

        if (!c.vars.accessToken) {
            throw new Error(
                "Agent access token not set; did you call start() with a token?",
            );
        }

        const abortController = new AbortController();
        c.vars.abortController = abortController;

        if (!c.vars.sink) {
            throw new Error("Sink not initialized");
        }

        try {
            const tools = {
                ...c.vars.config.createTools(c.vars.accessToken),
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
                        c.state.pendingHumanRequest = {
                            questions,
                            createdAt: new Date().toISOString(),
                        };
                        c.state.status = "awaiting_human";

                        return "Awaiting human response.";
                    },
                }),
            };

            const result = streamText({
                model: c.vars.config.model,
                messages: c.state.messages,
                tools,
                stopWhen: stepCountIs(1),
                abortSignal: abortController.signal,
                experimental_transform: smoothStream({
                    chunking: "word",
                }),
            });

            const stream = result.toUIMessageStream();

            for await (const message of stream) {
                const binary = encode(message);
                await c.vars.sink.append(AppendRecord.make(binary));
            }

            const response = await result.response;
            c.state.messages.push(...response.messages);

            c.state.stepCount = c.state.stepCount + 1;
        } catch (error: any) {
            c.state.status = "failed";
            c.state.error = error.message;
        }
    }

    return agent;
}
