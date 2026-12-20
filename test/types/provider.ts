// Compiled by `npm run typecheck`, never run: the public types as a Medusa project meets them,
// against the SDK in the lockfile and, in the `floor` job, the SDK and the framework at their floors.
import type { INotificationProvider } from "@medusajs/framework/types";

import provider, {
  MailkubeNotificationProviderService,
  type MailkubeProviderData,
  type MailkubeProviderOptions,
} from "../../src/providers/mailkube/index.js";
import { toSendParams } from "../../src/payload.js";

// The service is a Medusa notification provider.
export const asProvider: INotificationProvider = new MailkubeNotificationProviderService(
  {},
  { channels: ["email"] },
);

// The entry's default is what Medusa's loader reads.
export const services: unknown[] = provider.services;

export const options: MailkubeProviderOptions = {
  channels: ["email"],
  api_key: "mk_test",
  base_url: "https://api.mailkube.com/mta/v1/",
  timeout_ms: 5000,
  from: "Acme <hello@acme.test>",
  reply_to: "support@acme.test",
};

export const data: MailkubeProviderData = {
  cc: ["a@example.test"],
  bcc: "b@example.test",
  reply_to: "support@acme.test",
  headers: { "X-Order": "order_1" },
  tags: [{ name: "kind", value: "order" }],
  topic: "orders",
  scheduled_at: new Date(),
  batch_id: "batch_1",
};

export const unknownKey: MailkubeProviderData = {
  // @ts-expect-error: not a Mailkube send option
  personalizations: [],
};

// @ts-expect-error: channels is required
export const missingChannels: MailkubeProviderOptions = { api_key: "mk_test" };

// The payload is `Partial<SendEmailParams>` because `from`, `to` and `subject` may be unset: the
// API names a missing one. The single cast to the SDK's required fields is at the SDK call.
export const partial: ReturnType<typeof toSendParams> = toSendParams({ to: "a@example.test" }, {});
