/**
 * One Medusa attachment to an SDK `Attachment`.
 *
 * The provider reads no file and fetches no URL: an attachment carries its content as a base64
 * string, which is how Medusa's own SendGrid provider passes it on and how the SDK reads a string.
 * `assertSendable` refuses anything else (a `Buffer`, an inline disposition, a content id).
 */
import type { Attachment } from "@mailkube/mailkube-node";

import { isUnset } from "./unset.js";

/** A notification's attachment, as the provider accepts it. */
export interface NotificationAttachment {
  /** The file name the recipient sees. */
  filename: string;
  /** The content, as a base64 string. */
  content: string;
  /** The MIME type, left to the API when unset. */
  content_type?: string | null;
  /** Only `attachment` is supported; Mailkube has no inline disposition. */
  disposition?: "attachment" | null;
}

/**
 * Map one attachment.
 * @param entry - The attachment.
 * @returns The SDK attachment.
 */
export function toAttachment(entry: NotificationAttachment): Attachment {
  return {
    filename: entry.filename,
    content: entry.content,
    ...(isUnset(entry.content_type) ? {} : { contentType: entry.content_type }),
  };
}
