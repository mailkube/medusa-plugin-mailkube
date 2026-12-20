import { defineConfig, loadEnv } from "@medusajs/framework/utils";

loadEnv(process.env.NODE_ENV ?? "test", process.cwd());

// The Notification Module with Mailkube as its one provider, registered by the package path a
// project writes after `npm install medusa-plugin-mailkube`. `MAILKUBE_PLUGIN_ENTRY` adds the
// package as a plugin as well, which only `plugin-entry.spec.ts` sets.
module.exports = defineConfig({
  projectConfig: {
    databaseUrl: process.env.DATABASE_URL,
    http: {
      storeCors: "*",
      adminCors: "*",
      authCors: "*",
      jwtSecret: "harness-jwt-secret",
      cookieSecret: "harness-cookie-secret",
    },
  },
  admin: { disable: true },
  plugins: process.env.MAILKUBE_PLUGIN_ENTRY ? ["medusa-plugin-mailkube"] : [],
  modules: [
    {
      resolve: "@medusajs/medusa/notification",
      options: {
        providers: [
          {
            resolve: "medusa-plugin-mailkube/providers/mailkube",
            id: "mailkube",
            options: {
              channels: ["email"],
              api_key: process.env.MAILKUBE_API_KEY,
              base_url: process.env.MAILKUBE_BASE_URL,
              from: "Acme <hello@acme.test>",
              reply_to: "support@acme.test",
            },
          },
        ],
      },
    },
  ],
});
