import { tool } from "ai";
import * as z from "zod";
import { google } from "googleapis";

const createGmailClient = (accessToken: string) => {
    const auth = new google.auth.OAuth2();
    auth.setCredentials({ access_token: accessToken });
    return google.gmail({ version: "v1", auth });
};

export const createEmailTools = (accessToken: string) => {
    return {
        list_emails: tool({
            name: "list_emails",
            description: "List emails matching a query",
            inputSchema: z.object({
                query: z
                    .string()
                    .describe(
                        "Gmail search query (e.g., 'from:person@example.com', 'is:unread')",
                    ),
                maxResults: z.number().optional().default(10),
            }),
            execute: async ({ query, maxResults }) => {
                const gmail = createGmailClient(accessToken);
                const res = await gmail.users.messages.list({
                    userId: "me",
                    q: query,
                    maxResults,
                });

                const messages = res.data.messages || [];
                const summaries = [];

                // Fetch minimal details for each message
                for (const msg of messages) {
                    if (!msg.id) continue;
                    const detail = await gmail.users.messages.get({
                        userId: "me",
                        id: msg.id,
                        format: "metadata",
                        metadataHeaders: ["Subject", "From", "Date"],
                    });

                    const headers = detail.data.payload?.headers || [];
                    const subject =
                        headers.find((h) => h.name === "Subject")?.value ||
                        "(No Subject)";
                    const from =
                        headers.find((h) => h.name === "From")?.value ||
                        "(Unknown)";
                    const date =
                        headers.find((h) => h.name === "Date")?.value ||
                        "(Unknown)";

                    summaries.push({
                        id: msg.id,
                        threadId: msg.threadId,
                        subject,
                        from,
                        date,
                        snippet: detail.data.snippet,
                    });
                }

                return JSON.stringify(summaries);
            },
        }),

        get_thread: tool({
            name: "get_thread",
            description: "Get full content of an email thread",
            inputSchema: z.object({
                threadId: z
                    .string()
                    .describe("The ID of the thread to retrieve"),
            }),
            execute: async ({ threadId }) => {
                const gmail = createGmailClient(accessToken);
                const res = await gmail.users.threads.get({
                    userId: "me",
                    id: threadId,
                });

                const messages = res.data.messages || [];
                return messages
                    .map((msg) => {
                        const headers = msg.payload?.headers || [];
                        const from =
                            headers.find((h) => h.name === "From")?.value ||
                            "Unknown";
                        const date =
                            headers.find((h) => h.name === "Date")?.value ||
                            "Unknown";
                        const body =
                            msg.snippet ||
                            "(No snippet available, implementation simplified)";

                        return `[${date}] ${from}: ${body}`;
                    })
                    .join("\n\n");
            },
        }),

        send_email: tool({
            name: "send_email",
            description: "Send an email",
            inputSchema: z.object({
                to: z.string().describe("Recipient email address"),
                subject: z.string().describe("Email subject"),
                body: z.string().describe("Email body content (text/plain)"),
                threadId: z
                    .string()
                    .optional()
                    .describe(
                        "Thread ID to reply to. If provided, subject is ignored.",
                    ),
            }),
            execute: async ({ to, subject, body, threadId }) => {
                const gmail = createGmailClient(accessToken);

                // Construct a basic MIME message
                // In a real app, use a library like 'nodemailer' or 'mailcomposer' to handle encoding properly
                const messageParts = [
                    `To: ${to}`,
                    "Content-Type: text/plain; charset=utf-8",
                    "MIME-Version: 1.0",
                    `Subject: ${subject}`,
                    "",
                    body,
                ];

                if (threadId) {
                    // For replies, you often need 'In-Reply-To' and 'References' headers from the previous message
                    // This is a simplified implementation.
                    // Gmail API handles threading if 'threadId' is passed in the API call,
                    // but the 'Subject' usually needs to match (e.g., "Re: ...")
                }

                const message = messageParts.join("\n");
                const encodedMessage = Buffer.from(message)
                    .toString("base64")
                    .replace(/\+/g, "-")
                    .replace(/\//g, "_")
                    .replace(/=+$/, "");

                await gmail.users.messages.send({
                    userId: "me",
                    requestBody: {
                        raw: encodedMessage,
                        threadId: threadId,
                    },
                });

                return "Email sent successfully.";
            },
        }),

        create_draft: tool({
            name: "create_draft",
            description: "Create a draft email",
            inputSchema: z.object({
                to: z.string().describe("Recipient email address"),
                subject: z.string().describe("Email subject"),
                body: z.string().describe("Email body content"),
            }),
            execute: async ({ to, subject, body }) => {
                const gmail = createGmailClient(accessToken);

                const messageParts = [
                    `To: ${to}`,
                    "Content-Type: text/plain; charset=utf-8",
                    "MIME-Version: 1.0",
                    `Subject: ${subject}`,
                    "",
                    body,
                ];

                const message = messageParts.join("\n");
                const encodedMessage = Buffer.from(message)
                    .toString("base64")
                    .replace(/\+/g, "-")
                    .replace(/\//g, "_")
                    .replace(/=+$/, "");

                await gmail.users.drafts.create({
                    userId: "me",
                    requestBody: {
                        message: {
                            raw: encodedMessage,
                        },
                    },
                });

                return "Draft created successfully.";
            },
        }),
    };
};
