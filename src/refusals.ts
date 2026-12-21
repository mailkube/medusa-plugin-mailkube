/**
 * The shape check of everything the provider reads, and the refusals.
 *
 * Medusa hands `send()` the whole record, and a project fills `data`, `provider_data` and
 * `attachments` from its own code, so every field the provider reads is checked here, before any
 * request. A refusal is permanent, names the key and says what to do instead: a send never differs
 * silently from what was asked.
 *
 * Keys are matched against own-key allowlists (a `Map` over `Object.keys`), so `constructor`,
 * `toString` and a JSON `__proto__` key are refused as unknown and never accepted through the
 * prototype. Keys of the record that the provider does not read are Medusa's own bookkeeping and
 * pass.
 */
import { refusal } from "./errors.js";
import type { SendableNotification } from "./payload.js";
import { isUnset } from "./unset.js";

/** A plain object, whatever realm made it. */
type PlainObject = Record<string, unknown>;

/** One field's check: throws a refusal when the value is malformed. */
type Check = (value: unknown, key: string) => void;

const TEMPLATES_UNSUPPORTED =
  "Mailkube template ids are not supported; render the content and pass it in `content`";

const PROVIDER_DATA_KEYS = "cc, bcc, reply_to, headers, tags, topic, scheduled_at and batch_id";

/** Why a `provider_data` key that looks mappable, or familiar, is refused instead. */
const REFUSED_PROVIDER_DATA_KEYS = new Map<string, string>([
  ["template_id", TEMPLATES_UNSUPPORTED],
  ["templateId", TEMPLATES_UNSUPPORTED],
  ["variables", TEMPLATES_UNSUPPORTED],
  ["dynamic_template_data", TEMPLATES_UNSUPPORTED],
  ["replyTo", 'not supported; the key is "reply_to"'],
  ["scheduledAt", 'not supported; the key is "scheduled_at"'],
  ["batchId", 'not supported; the key is "batch_id"'],
  [
    "personalizations",
    "not supported; it is a SendGrid field, and the provider sends only what it maps",
  ],
]);

/**
 * Whether a value is a plain object.
 * @param value - Anything.
 * @returns True for `{}`-like objects, false for arrays, null, dates, buffers and primitives.
 */
function isPlainObject(value: unknown): value is PlainObject {
  return Object.prototype.toString.call(value) === "[object Object]";
}

/**
 * Throw a refusal unless the condition holds.
 * @param condition - What must be true.
 * @param key - The field's path.
 * @param reason - Why it is refused.
 */
function ensure(condition: boolean, key: string, reason: string): asserts condition {
  if (!condition) {
    throw refusal(key, reason);
  }
}

/**
 * Check that a value is a string.
 * @param value - The value.
 * @param key - The field's path.
 */
function checkString(value: unknown, key: string): void {
  ensure(typeof value === "string", key, "must be a string");
}

/**
 * Check a string or a list of strings.
 * @param value - The value.
 * @param key - The field's path.
 */
function checkStrings(value: unknown, key: string): void {
  const reason = "must be a string or a list of strings";
  if (Array.isArray(value)) {
    ensure(
      value.every((entry) => typeof entry === "string"),
      key,
      reason,
    );
    return;
  }
  ensure(typeof value === "string", key, reason);
}

/**
 * Check an object whose every value is a string.
 * @param value - The value.
 * @param key - The field's path.
 */
function checkStringRecord(value: unknown, key: string): void {
  ensure(
    isPlainObject(value) && Object.values(value).every((entry) => typeof entry === "string"),
    key,
    "must be an object of string values",
  );
}

/**
 * Check the tags: a list of `{ name, value }` with string members.
 * @param value - The value.
 * @param key - The field's path.
 */
function checkTags(value: unknown, key: string): void {
  ensure(Array.isArray(value), key, "must be a list of { name, value }");
  value.forEach((tag: unknown, index) => {
    ensure(
      isPlainObject(tag) && typeof tag.name === "string" && typeof tag.value === "string",
      `${key}[${String(index)}]`,
      "must be { name, value }, both strings",
    );
  });
}

/**
 * Check `scheduled_at`: a string, or a Date.
 * @param value - The value.
 * @param key - The field's path.
 */
function checkScheduledAt(value: unknown, key: string): void {
  ensure(typeof value === "string" || value instanceof Date, key, "must be a string or a Date");
}

/** The checks of the keys under `provider_data`. `null` and `""` count as unset. */
const PROVIDER_DATA_CHECKS = new Map<string, Check>([
  ["cc", checkStrings],
  ["bcc", checkStrings],
  ["reply_to", checkStrings],
  ["headers", checkStringRecord],
  ["tags", checkTags],
  ["topic", checkString],
  ["scheduled_at", checkScheduledAt],
  ["batch_id", checkString],
]);

/**
 * Check `provider_data`: own keys from the allowlist, each of its shape.
 * @param value - The value.
 * @param key - The field's path.
 */
function checkProviderData(value: unknown, key: string): void {
  ensure(isPlainObject(value), key, "must be an object");
  for (const name of Object.keys(value)) {
    const check = PROVIDER_DATA_CHECKS.get(name);
    ensure(
      check !== undefined,
      `${key}.${name}`,
      REFUSED_PROVIDER_DATA_KEYS.get(name) ??
        `not supported; the provider forwards only ${PROVIDER_DATA_KEYS}`,
    );
    if (!isUnset(value[name])) {
      check(value[name], `${key}.${name}`);
    }
  }
}

/**
 * Check one attachment's content: a base64 string, never bytes.
 * @param value - The value.
 * @param key - The attachment's path.
 */
function checkAttachmentContent(value: unknown, key: string): void {
  ensure(
    typeof value === "string",
    key,
    'must be a base64 string (encode a Buffer with `buffer.toString("base64")`)',
  );
}

/**
 * Check one attachment.
 * @param value - The attachment.
 * @param key - Its path, such as `attachments[0]`.
 */
function checkAttachment(value: unknown, key: string): void {
  ensure(isPlainObject(value), key, "must be an object");
  checkString(value.filename, `${key}.filename`);
  checkAttachmentContent(value.content, `${key}.content`);
  if (!isUnset(value.content_type)) {
    checkString(value.content_type, `${key}.content_type`);
  }
  ensure(
    isUnset(value.disposition) || value.disposition === "attachment",
    `${key}.disposition`,
    "only `attachment` is supported; the API has no inline disposition",
  );
  ensure(isUnset(value.id), `${key}.id`, "not supported; the API has no content id");
}

/**
 * Check the list of attachments.
 * @param value - The value.
 * @param key - The field's path.
 */
function checkAttachments(value: unknown, key: string): void {
  ensure(Array.isArray(value), key, "must be a list");
  value.forEach((entry: unknown, index) => {
    checkAttachment(entry, `${key}[${String(index)}]`);
  });
}

/**
 * Check `content`: an object whose subject, html and text are strings when set.
 * @param value - The value.
 * @param key - The field's path.
 */
function checkContent(value: unknown, key: string): void {
  ensure(isPlainObject(value), key, "must be an object with subject, html and text");
  for (const name of ["subject", "html", "text"]) {
    if (!isUnset(value[name])) {
      checkString(value[name], `${key}.${name}`);
    }
  }
}

/**
 * Refuse a send that has nothing to send: Mailkube sends the rendered content, so a notification
 * with a template and no html or text cannot go out.
 * @param notification - The notification, its shapes already checked.
 */
function ensureRendered(notification: PlainObject): void {
  const content = isPlainObject(notification.content) ? notification.content : {};
  const rendered = !isUnset(content.html) || !isUnset(content.text);
  const template = notification.template;
  const label =
    typeof template === "string" && template !== ""
      ? `The notification's template ("${template}") is a label Medusa keeps; Mailkube template ids are not supported.`
      : "Mailkube template ids are not supported.";
  ensure(
    rendered,
    "content",
    `Mailkube sends the rendered content: pass "content" with "html" or "text". ${label}`,
  );
}

/** The checks of the fields the provider reads. `null` and `""` count as unset. */
const FIELD_CHECKS = new Map<string, Check>([
  ["to", checkString],
  ["from", checkString],
  ["content", checkContent],
  ["attachments", checkAttachments],
  ["provider_data", checkProviderData],
]);

/**
 * Check what Medusa's Notification Module passed to `send()`.
 * @param notification - The notification, as received.
 * @throws {MailkubeNotificationError} A permanent refusal naming the key, before any request.
 */
export function assertSendable(
  notification: unknown,
): asserts notification is SendableNotification {
  ensure(isPlainObject(notification), "notification", "must be an object");
  for (const [key, check] of FIELD_CHECKS) {
    if (!isUnset(notification[key])) {
      check(notification[key], key);
    }
  }
  ensureRendered(notification);
}
