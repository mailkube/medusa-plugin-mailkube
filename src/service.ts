/**
 * The Medusa adapter: a notification provider that sends through one Mailkube client.
 *
 * The Notification Module builds the service lazily, by the container, at the first send, so a
 * constructor error would surface there and not at startup; every option check therefore lives in
 * `validateOptions`, which Medusa's loader calls at module load. This is the only file that holds
 * the client and Medusa's base class; it orchestrates and maps nothing.
 */
import type { Mailkube, SendEmailParams } from "@mailkube/mailkube-node";
import type { NotificationTypes } from "@medusajs/framework/types";
import { AbstractNotificationProviderService } from "@medusajs/framework/utils";

import { assertOptions, createClient, type MailkubeProviderOptions } from "./config.js";
import { toNotificationError, toOptionsError } from "./errors.js";
import { toSendParams } from "./payload.js";
import { assertSendable } from "./refusals.js";

/**
 * What `send()` receives at run time: Medusa's type omits the record's own `id`, which the module
 * adds (stable across retries from `@medusajs/notification` 2.22.7) and the provider sends as the
 * `Idempotency-Key`.
 */
export type ProviderNotification = NotificationTypes.ProviderSendNotificationDTO & { id?: string };

/** The Mailkube notification provider for Medusa's Notification Module. */
export class MailkubeNotificationProviderService extends AbstractNotificationProviderService {
  /** The provider's identifier, the first half of its id in the module's registry. */
  static override readonly identifier = "notification-mailkube";

  protected readonly client_: Mailkube;
  protected readonly options_: MailkubeProviderOptions;

  /**
   * Check the provider block's options, at module load.
   * @param options - The `options` of the provider block in `medusa-config.ts`.
   * @throws {MedusaError} `INVALID_DATA`, naming the option at fault: a missing or empty
   *   `channels`, an unknown or mistyped option, or no API key.
   */
  static override validateOptions(options: Record<string, unknown>): void {
    try {
      assertOptions(options);
      createClient(options);
    } catch (error) {
      throw toOptionsError(error);
    }
  }

  /**
   * Build the one client this service sends through.
   * @param _dependencies - The module container's dependencies; none are used.
   * @param options - The provider block's options, already checked by `validateOptions`.
   */
  constructor(_dependencies: Record<string, unknown>, options: MailkubeProviderOptions) {
    super();
    this.options_ = options;
    this.client_ = createClient(options);
  }

  /**
   * Send one notification through Mailkube.
   * @param notification - The record the Notification Module is about to persist.
   * @returns The Mailkube message id, which Medusa stores as the notification's `external_id`.
   * @throws {MailkubeNotificationError} A permanent refusal or API error (`Mailkube refused the
   *   message`), or a transient one (`Mailkube could not send the message`) that a retry with the
   *   same `idempotency_key` may clear.
   */
  override async send(
    notification: ProviderNotification,
  ): Promise<NotificationTypes.ProviderSendNotificationResultsDTO> {
    try {
      assertSendable(notification);
      // The one cast: from, to and subject may be unset here, and the API names a missing one
      // with `missing_required_field` (test/types/provider.ts pins this).
      const params = toSendParams(notification, this.options_) as SendEmailParams;
      const email = await this.client_.emails.send(params);
      return { id: email.id };
    } catch (error) {
      throw toNotificationError(error);
    }
  }
}
