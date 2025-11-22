import { tool } from "ai";
import * as z from "zod";
import { google } from "googleapis";

const createCalendarClient = (accessToken: string) => {
    const auth = new google.auth.OAuth2();
    auth.setCredentials({ access_token: accessToken });
    return google.calendar({ version: "v3", auth });
};

export const createCalendarTools = (accessToken: string) => {
    return {
        list_events: tool({
            name: "list_events",
            description: "List calendar events for a time range",
            inputSchema: z.object({
                timeMin: z
                    .string()
                    .describe(
                        "Start time in ISO format (e.g., 2023-01-01T00:00:00Z)",
                    ),
                timeMax: z
                    .string()
                    .describe(
                        "End time in ISO format (e.g., 2023-01-07T23:59:59Z)",
                    ),
                maxResults: z.number().optional().default(10),
            }),
            execute: async ({ timeMin, timeMax, maxResults }) => {
                const calendar = createCalendarClient(accessToken);
                const res = await calendar.events.list({
                    calendarId: "primary",
                    timeMin,
                    timeMax,
                    maxResults,
                    singleEvents: true,
                    orderBy: "startTime",
                });

                const events = res.data.items || [];
                return JSON.stringify(
                    events.map((event) => ({
                        id: event.id,
                        summary: event.summary,
                        start: event.start,
                        end: event.end,
                        attendees: event.attendees,
                        status: event.status,
                    })),
                );
            },
        }),

        create_event: tool({
            name: "create_event",
            description: "Create a new calendar event",
            inputSchema: z.object({
                summary: z.string().describe("Event title"),
                description: z
                    .string()
                    .optional()
                    .describe("Event description"),
                startTime: z.string().describe("Start time in ISO format"),
                endTime: z.string().describe("End time in ISO format"),
                attendees: z
                    .array(z.string())
                    .optional()
                    .describe("List of attendee email addresses"),
                location: z.string().optional().describe("Event location"),
            }),
            execute: async ({
                summary,
                description,
                startTime,
                endTime,
                attendees,
                location,
            }) => {
                const calendar = createCalendarClient(accessToken);

                const event = {
                    summary,
                    description,
                    start: { dateTime: startTime },
                    end: { dateTime: endTime },
                    location,
                    attendees: attendees?.map((email) => ({ email })),
                };

                const res = await calendar.events.insert({
                    calendarId: "primary",
                    requestBody: event,
                    sendUpdates: "all",
                });

                return `Event created successfully. Link: ${res.data.htmlLink}`;
            },
        }),

        update_event: tool({
            name: "update_event",
            description: "Update an existing calendar event",
            inputSchema: z.object({
                eventId: z.string().describe("The ID of the event to update"),
                summary: z.string().optional().describe("New title"),
                startTime: z.string().optional().describe("New start time"),
                endTime: z.string().optional().describe("New end time"),
                description: z.string().optional().describe("New description"),
            }),
            execute: async ({
                eventId,
                summary,
                startTime,
                endTime,
                description,
            }) => {
                const calendar = createCalendarClient(accessToken);

                // First get the event to patch it
                const existing = await calendar.events.get({
                    calendarId: "primary",
                    eventId,
                });

                const patch: any = { ...existing.data };
                if (summary) patch.summary = summary;
                if (description) patch.description = description;
                if (startTime) patch.start = { dateTime: startTime };
                if (endTime) patch.end = { dateTime: endTime };

                const res = await calendar.events.update({
                    calendarId: "primary",
                    eventId,
                    requestBody: patch,
                    sendUpdates: "all",
                });

                return `Event updated successfully. Link: ${res.data.htmlLink}`;
            },
        }),

        delete_event: tool({
            name: "delete_event",
            description: "Delete a calendar event",
            inputSchema: z.object({
                eventId: z.string().describe("The ID of the event to delete"),
            }),
            execute: async ({ eventId }) => {
                const calendar = createCalendarClient(accessToken);
                await calendar.events.delete({
                    calendarId: "primary",
                    eventId,
                    sendUpdates: "all",
                });
                return "Event deleted successfully.";
            },
        }),

        free_busy: tool({
            name: "free_busy",
            description: "Check availability for a time range",
            inputSchema: z.object({
                timeMin: z.string().describe("Start of window"),
                timeMax: z.string().describe("End of window"),
                emails: z
                    .array(z.string())
                    .describe("Emails to check availability for"),
            }),
            execute: async ({ timeMin, timeMax, emails }) => {
                const calendar = createCalendarClient(accessToken);
                const res = await calendar.freebusy.query({
                    requestBody: {
                        timeMin,
                        timeMax,
                        items: emails.map((id) => ({ id })),
                    },
                });

                return JSON.stringify(res.data.calendars);
            },
        }),
    };
};
