import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { db } from "@/db";

import * as schema from "@/db/schema";
import { ensurePersonalWorkspace } from "@/modules/workspaces/server/access";
import { sendAccountVerificationEmail } from "@/lib/email";
import { getOAuthProviderConfiguration } from "@/lib/oauth-providers";

const oauthConfiguration = getOAuthProviderConfiguration(process.env);

for (const warning of oauthConfiguration.warnings) {
  console.warn(`[auth] ${warning}`);
}

export const auth = betterAuth({
  ...(oauthConfiguration.availableProviders.length > 0
    ? { socialProviders: oauthConfiguration.socialProviders }
    : {}),
  rateLimit: {
    enabled: true,
    storage: "database",
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/sign-up/email": { window: 60, max: 5 },
      "/forget-password": { window: 60, max: 5 },
      "/reset-password": { window: 60, max: 5 },
      "/send-verification-email": { window: 60, max: 5 },
    },
  },
  databaseHooks: { user: { create: { after: async (created) => { await ensurePersonalWorkspace(created.id); } } } },
  emailVerification: {
    sendVerificationEmail: async ({ user, url }) => {
      await sendAccountVerificationEmail(user.email, url);
    },
  },
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 10,
  },
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      ...schema,
    },
  }),
});
