import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework";
import { Modules } from "@medusajs/framework/utils";

// Medusa's own recipe for a password reset email: a subscriber on `auth.password_reset` that
// creates a notification with the rendered content.
export default async function passwordResetHandler({
  event: { data },
  container,
}: SubscriberArgs<{ entity_id: string; token: string; actor_type: string }>) {
  const notifications = container.resolve(Modules.NOTIFICATION);
  await notifications.createNotifications({
    to: data.entity_id,
    channel: "email",
    template: "reset-password",
    content: {
      subject: "Reset your password",
      html: `<p>Reset it with the token <b>${data.token}</b>.</p>`,
      text: `Reset it with the token ${data.token}.`,
    },
  });
}

export const config: SubscriberConfig = {
  event: "auth.password_reset",
};
