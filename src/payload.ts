/**
 * The one payload module: a Medusa notification and the provider's defaults to the SDK's send
 * parameters.
 *
 * Nothing else maps a message. A field that is not set (`undefined`, `null` or `""`) is left out, so
 * the API names a missing `from`, `to` or `subject` itself instead of this package guessing.
 * `template` and `data` are never read: Medusa stores them, and Mailkube sends the rendered
 * `content` as given.
 */
import type { SendEmailParams } from "@mailkube/mailkube-node";

import { toAttachment, type NotificationAttachment } from "./attachments.js";
import type { MailkubeProviderOptions } from "./config.js";
import { isUnset, omitUndefined } from "./unset.js";

/** The rendered message a notification carries. */
export interface NotificationContent {
  subject?: string;
  html?: string;
  text?: string;
}

/**
 * The fields of Medusa's notification record that the provider reads, once `assertSendable` has
 * checked their shapes. Everything else on the record is Medusa's own bookkeeping.
 */
export interface SendableNotification {
  to?: string | null;
  from?: string | null;
  content?: NotificationContent | null;
  attachments?: NotificationAttachment[] | null;
}

/** The provider defaults the payload reads. */
export type PayloadDefaults = Pick<MailkubeProviderOptions, "from" | "reply_to">;

/**
 * Keep a value only when it is set.
 * @param value - A string field.
 * @returns The value, or `undefined` when it is unset.
 */
function setOrUndefined(value: string | null | undefined): string | undefined {
  return isUnset(value) ? undefined : value;
}

/**
 * The sender: the notification's own `from`, trimmed, else the provider's default.
 * @param notification - The notification.
 * @param defaults - The provider defaults.
 * @returns The sender, or `undefined` when neither is set.
 */
function sender(notification: SendableNotification, defaults: PayloadDefaults): string | undefined {
  const own = notification.from?.trim();
  return setOrUndefined(own) ?? setOrUndefined(defaults.from);
}

/**
 * Map a notification to the SDK's send parameters.
 *
 * Unset keys are absent from the result. The result is `Partial` because `from`, `to` and `subject`
 * may be unset here and are required by the SDK's type: the single cast is at the SDK call, where
 * the API answers a missing one with `missing_required_field`.
 * @param notification - The notification `send()` received, already checked.
 * @param defaults - The provider's `from` and `reply_to` defaults.
 * @returns The send parameters.
 */
export function toSendParams(
  notification: SendableNotification,
  defaults: PayloadDefaults,
): Partial<SendEmailParams> {
  const content = notification.content ?? {};
  return omitUndefined({
    from: sender(notification, defaults),
    to: setOrUndefined(notification.to),
    subject: setOrUndefined(content.subject),
    html: setOrUndefined(content.html),
    text: setOrUndefined(content.text),
    replyTo: setOrUndefined(defaults.reply_to),
    attachments: notification.attachments?.length
      ? notification.attachments.map(toAttachment)
      : undefined,
  });
}
