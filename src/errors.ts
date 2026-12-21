/**
 * The provider's error, in the shape Medusa reads.
 *
 * Medusa keeps only an error's message: the Notification Module marks the notification `failure`
 * and rethrows `Failed to send notification with id <id>:\n<message>` as an `UNEXPECTED_STATE`,
 * whatever the provider threw (`.rules/MEDUSA_INTEGRATION.md`, The error contract). The provider
 * therefore throws a `MedusaError` subclass, which is the contract, and starts the message with
 * the class of the failure, which is the part that survives.
 */
import {
  ApiError,
  AuthenticationError,
  ConflictError,
  ConnectionError,
  MailkubeError,
} from "@mailkube/mailkube-node";
import { MedusaError } from "@medusajs/framework/utils";

const RETRY = "retry with the same idempotency_key if you passed one";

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

/**
 * Whether sending the same message again may succeed: a rate limit, a server error, or a
 * concurrent request with the same idempotency key. Anything else the API said is final.
 * @param error - The API error.
 * @returns True when a retry may get a different answer.
 */
function isTransient(error: ApiError): boolean {
  return (
    error.statusCode === 429 ||
    error.statusCode >= 500 ||
    (error instanceof ConflictError && error.errorName === "concurrent_idempotent_requests")
  );
}

/**
 * Medusa's error type for an API answer.
 * @param error - The API error.
 * @returns `UNAUTHORIZED` for a refused key, `CONFLICT` for an idempotency conflict,
 *   `UNEXPECTED_STATE` when a retry may work, `INVALID_DATA` for everything else.
 */
function typeOf(error: ApiError): MedusaErrorType {
  if (isTransient(error)) {
    return MedusaError.Types.UNEXPECTED_STATE;
  }
  if (error instanceof AuthenticationError) {
    return MedusaError.Types.UNAUTHORIZED;
  }
  return error instanceof ConflictError
    ? MedusaError.Types.CONFLICT
    : MedusaError.Types.INVALID_DATA;
}

/**
 * The start of the message: the class of the failure, which is the part Medusa keeps.
 * @param error - The API error.
 * @param permanent - Whether a retry cannot succeed.
 * @returns The prefix, with the wait the API asked for when it gave one.
 */
function lead(error: ApiError, permanent: boolean): string {
  if (permanent) {
    return "Mailkube refused the message";
  }
  const wait = error.retryAfter === undefined ? "" : `, after ${String(error.retryAfter)}s`;
  return `Mailkube could not send the message, ${RETRY}${wait}`;
}

/**
 * Translate an API error: the API's reason, its name and the request id in the message, so what
 * Medusa keeps is something a developer can act on.
 * @param error - The API error.
 * @returns The provider error.
 */
function fromApiError(error: ApiError): MailkubeNotificationError {
  const permanent = !isTransient(error);
  const detail = [error.errorName, error.requestId && `request ${error.requestId}`]
    .filter(Boolean)
    .join(", ");
  return new MailkubeNotificationError(`${lead(error, permanent)}: ${error.message} (${detail})`, {
    type: typeOf(error),
    permanent,
    errorName: error.errorName,
    retryAfter: error.retryAfter,
    requestId: error.requestId,
    cause: error,
  });
}

/**
 * Translate whatever `send()` raised into the provider's error.
 *
 * An SDK refusal made before any request, a malformed value that raised a `TypeError` and every
 * other exception are permanent: sending the same message again raises the same exception.
 * @param error - The raised value.
 * @returns The error to reject with.
 */
export function toNotificationError(error: unknown): MailkubeNotificationError {
  if (error instanceof MailkubeNotificationError) {
    return error;
  }
  if (error instanceof ApiError) {
    return fromApiError(error);
  }
  if (error instanceof ConnectionError) {
    return new MailkubeNotificationError(
      `Mailkube could not be reached, ${RETRY}: ${error.message}`,
      {
        type: MedusaError.Types.UNEXPECTED_STATE,
        permanent: false,
        cause: error,
      },
    );
  }
  return new MailkubeNotificationError(error instanceof Error ? error.message : String(error), {
    type: MedusaError.Types.INVALID_DATA,
    permanent: true,
    cause: error,
  });
}

/**
 * The error `validateOptions` throws, which Medusa shows when the application starts.
 * @param error - What `assertOptions` or `createClient` raised: a `TypeError` naming the option,
 *   or the SDK's `MailkubeError` for a missing or unsendable key.
 * @returns An `INVALID_DATA` error naming the option as the provider block spells it.
 */
export function toOptionsError(error: unknown): MedusaError {
  const message = error instanceof Error ? error.message : String(error);
  const hint = error instanceof MailkubeError ? ' (the provider option is "api_key")' : "";
  return new MedusaError(
    MedusaError.Types.INVALID_DATA,
    `Invalid Mailkube provider options: ${message}${hint}`,
  );
}
