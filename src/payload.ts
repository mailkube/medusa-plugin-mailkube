/**
 * The one payload module: a Medusa notification and the provider's defaults to the SDK's send
 * parameters.
 *
 * Nothing else maps a message. A field that is not set (`undefined`, `null` or `""`) is left out, so
 * the API names a missing `from`, `to` or `subject` itself instead of this package guessing.
 * `template` and `data` are never read: Medusa stores them, and Mailkube sends the rendered
 * `content` as given.
 */
import type { SendEmailParams, Tag } from "@mailkube/mailkube-node";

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
 * The shape of a notification's `provider_data`: Mailkube's own send options. Medusa types the bag
 * as `Record<string, unknown>` and leaves its use to the provider ("cc and bcc for emails").
 * `snake_case`, as Medusa's own fields are; any other key is refused by `assertSendable`.
 */
export interface MailkubeProviderData {
  /** Carbon copy recipients. */
  cc?: string | string[];
  /** Blind carbon copy recipients. */
  bcc?: string | string[];
  /** Reply-to addresses, replacing the provider's `reply_to` option for this message. */
  reply_to?: string | string[];
  /** Custom headers: names `[A-Za-z0-9-]` up to 64 characters, single-line values. */
  headers?: Record<string, string>;
  /** Tags for filtering and reporting. */
  tags?: Tag[];
  /** The topic of the message, for subscription preferences. */
  topic?: string;
  /** When to send it. Medusa records the notification `success` once Mailkube accepts it. */
  scheduled_at?: string | Date;
  /** The batch a scheduled message belongs to. */
  batch_id?: string;
}

/**
 * The fields of Medusa's notification record that the provider reads, once `assertSendable` has
 * checked their shapes. Everything else on the record is Medusa's own bookkeeping.
 */
export interface SendableNotification {
  /** The record's id, stable across retries from `@medusajs/notification` 2.22.7. */
  id?: string | null;
  to?: string | null;
  from?: string | null;
  content?: NotificationContent | null;
  attachments?: NotificationAttachment[] | null;
  provider_data?: MailkubeProviderData | null;
}

/** The provider defaults the payload reads. */
export type PayloadDefaults = Pick<MailkubeProviderOptions, "from" | "reply_to">;

/**
 * Keep a value only when it is set.
 * @param value - An optional field.
 * @returns The value, or `undefined` when it is unset.
 */
function setOrUndefined<T>(value: T | null | undefined | ""): T | undefined {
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
 * What `provider_data` adds to the message: its keys that are set, under the SDK's names.
 * @param data - The notification's `provider_data`.
 * @returns The send parameters it carries.
 */
function fromProviderData(data: MailkubeProviderData): Partial<SendEmailParams> {
  return {
    cc: setOrUndefined(data.cc),
    bcc: setOrUndefined(data.bcc),
    replyTo: setOrUndefined(data.reply_to),
    headers: data.headers ?? undefined,
    tags: data.tags ?? undefined,
    topic: setOrUndefined(data.topic),
    scheduledAt: setOrUndefined(data.scheduled_at),
    batchId: setOrUndefined(data.batch_id),
  };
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
  const data = omitUndefined(fromProviderData(notification.provider_data ?? {}));
  return omitUndefined({
    from: sender(notification, defaults),
    to: setOrUndefined(notification.to),
    subject: setOrUndefined(content.subject),
    html: setOrUndefined(content.html),
    text: setOrUndefined(content.text),
    attachments: notification.attachments?.length
      ? notification.attachments.map(toAttachment)
      : undefined,
    replyTo: data.replyTo ?? setOrUndefined(defaults.reply_to),
    ...data,
    idempotencyKey: setOrUndefined(notification.id),
  });
}
