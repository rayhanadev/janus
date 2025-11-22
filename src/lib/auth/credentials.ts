import { google } from "googleapis";
import { db } from "@/lib/db";
import { accounts } from "@/lib/db/schema/accounts";
import { eq, and } from "drizzle-orm";
import { env } from "@/env";

export async function getGoogleCredentials(userId: string): Promise<string> {
    const account = await db.query.accounts.findFirst({
        where: and(
            eq(accounts.userId, userId),
            eq(accounts.providerId, "google"),
        ),
    });

    if (!account) {
        throw new Error(`No Google account found for user ${userId}`);
    }

    if (!account.refreshToken) {
        if (
            account.accessToken &&
            account.accessTokenExpiresAt &&
            account.accessTokenExpiresAt > new Date()
        ) {
            return account.accessToken;
        }
        throw new Error(
            "No refresh token available and access token is expired or missing",
        );
    }

    const now = new Date();
    const expiry = account.accessTokenExpiresAt || new Date(0);
    const buffer = 60 * 1000; // 1 minute

    if (account.accessToken && expiry.getTime() > now.getTime() + buffer) {
        return account.accessToken;
    }

    const oauth2Client = new google.auth.OAuth2(
        env.GOOGLE_CLIENT_ID,
        env.GOOGLE_CLIENT_SECRET,
    );

    oauth2Client.setCredentials({
        refresh_token: account.refreshToken,
    });

    try {
        const { credentials } = await oauth2Client.refreshAccessToken();
        const newAccessToken = credentials.access_token;
        const newExpiryDate = credentials.expiry_date
            ? new Date(credentials.expiry_date)
            : undefined;

        if (!newAccessToken) {
            throw new Error(
                "Failed to refresh access token: no token returned",
            );
        }

        await db
            .update(accounts)
            .set({
                accessToken: newAccessToken,
                accessTokenExpiresAt: newExpiryDate,
                updatedAt: new Date(),
            })
            .where(eq(accounts.id, account.id));

        return newAccessToken;
    } catch (error) {
        console.error("Error refreshing Google token:", error);
        throw new Error("Failed to refresh Google access token");
    }
}
