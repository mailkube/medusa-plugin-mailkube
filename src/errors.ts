/**
 * The provider's error, in the shape Medusa reads.
 *
 * Medusa keeps only an error's message: the Notification Module marks the notification `failure`
 * and rethrows `Failed to send notification with id <id>:\n<message>` as an `UNEXPECTED_STATE`,
 * whatever the provider threw (`.rules/MEDUSA_INTEGRATION.md`, The error contract). The provider
 * therefore throws a `MedusaError` subclass, which is the contract, and starts the message with
 * the class of the failure, which is the part that survives.
 */
import { MedusaError } from "@medusajs/framework/utils";

/** One of Medusa's error types, such as `INVALID_DATA`. */
export type MedusaErrorType = (typeof MedusaError.Types)[keyof typeof MedusaError.Types];

/** What an error carries besides its message. */
export interface NotificationErrorFields {
  /** Medusa's error type. */
  type: MedusaErrorType;
  /** Whether sending the same message again would get the same answer. */
  permanent: boolean;
  /** The Mailkube API's machine-readable error name, such as `from_domain_not_allowed`. */
  errorName?: string;
  /** Seconds to wait before retrying, when the API said so. */
  retryAfter?: number;
  /** The Mailkube request id, for support. */
  requestId?: string;
  /** The SDK error or the exception behind this one. */
  cause?: unknown;
}

/**
 * The error `send()` rejects with.
 *
 * `permanent`, `errorName` and `requestId` are for code that calls `send()` itself. After a failed
 * `createNotifications` Medusa has reduced the error to its message, so decide on the message's
 * start: `Mailkube refused the message` or `Mailkube could not send the message`.
 */
export class MailkubeNotificationError extends MedusaError {
  /** Whether sending the same message again would get the same answer. */
  readonly permanent: boolean;
  /** The Mailkube API's machine-readable error name. */
  readonly errorName: string | undefined;
  /** Seconds to wait before retrying, when the API said so. */
  readonly retryAfter: number | undefined;
  /** The Mailkube request id. */
  readonly requestId: string | undefined;

  /**
   * Create the error.
   * @param message - What Medusa keeps and shows.
   * @param fields - What the error carries besides its message.
   */
  constructor(message: string, fields: NotificationErrorFields) {
    super(fields.type, message, fields.errorName, undefined, { cause: fields.cause });
    this.name = "MailkubeNotificationError";
    this.permanent = fields.permanent;
    this.errorName = fields.errorName;
    this.retryAfter = fields.retryAfter;
    this.requestId = fields.requestId;
  }
}

/**
 * The error for an input the provider refuses: permanent, naming the key.
 * @param key - The field's path, such as `attachments[0].disposition`.
 * @param reason - Why it is refused, and what to do instead.
 * @returns The error to throw.
 */
export function refusal(key: string, reason: string): MailkubeNotificationError {
  return new MailkubeNotificationError(`${key}: ${reason}`, {
    type: MedusaError.Types.INVALID_DATA,
    permanent: true,
  });
}
