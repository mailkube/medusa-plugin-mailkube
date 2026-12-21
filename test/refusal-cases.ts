/**
 * Every input the provider refuses, with the key it must name. Shared by the refusal tests and the
 * service tests, which also prove that no request is made for any of them.
 */
import { medusaNotification } from "./helpers.js";

/** A well-formed notification the cases below start from. */
export const VALID = medusaNotification();

/** One refused input. */
export interface RefusalCase {
  name: string;
  notification: unknown;
  /** The key the message must name. */
  key: string;
  /** What else the message must say, when the refusal points the caller somewhere. */
  hint?: RegExp;
}

const PROTO = JSON.parse(
  '{"to": "b@example.test", "content": {"text": "x"}, "provider_data": {"__proto__": {"polluted": true}}}',
) as unknown;

const withData = (provider_data: unknown): Record<string, unknown> => ({ ...VALID, provider_data });
const withAttachments = (...attachments: unknown[]): Record<string, unknown> => ({
  ...VALID,
  attachments,
});
const attachment = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  filename: "invoice.pdf",
  content: "JVBERi0xLjQK",
  ...overrides,
});

/** The refusals, one per row of the plan's shape and refusal table. */
export const REFUSAL_CASES: RefusalCase[] = [
  { name: "a notification that is null", notification: null, key: "notification" },
  { name: "a notification that is a string", notification: "x", key: "notification" },
  { name: "a notification that is a number", notification: 5, key: "notification" },
  { name: "a notification that is an array", notification: [], key: "notification" },

  { name: "to as a number", notification: { ...VALID, to: 5 }, key: "to" },
  { name: "to as a list", notification: { ...VALID, to: ["a@example.test"] }, key: "to" },
  { name: "to as an object", notification: { ...VALID, to: {} }, key: "to" },
  { name: "from as a number", notification: { ...VALID, from: 5 }, key: "from" },
  { name: "from as a list", notification: { ...VALID, from: ["a@example.test"] }, key: "from" },

  { name: "content as a string", notification: { ...VALID, content: "<p>x</p>" }, key: "content" },
  { name: "content as an array", notification: { ...VALID, content: [] }, key: "content" },
  {
    name: "content.subject as a number",
    notification: { ...VALID, content: { subject: 5, text: "x" } },
    key: "content.subject",
  },
  {
    name: "content.html as an object",
    notification: { ...VALID, content: { html: {} } },
    key: "content.html",
  },
  {
    name: "content.text as a list",
    notification: { ...VALID, content: { text: ["x"] } },
    key: "content.text",
  },
  {
    name: "no content, a template named",
    notification: { ...VALID, content: null, template: "order-placed" },
    key: "content",
    hint: /order-placed/,
  },
  {
    name: "content with a subject only",
    notification: { ...VALID, content: { subject: "Hi" } },
    key: "content",
    hint: /html.*text/,
  },
  {
    name: "content with empty html and text",
    notification: { ...VALID, content: { subject: "Hi", html: "", text: "" } },
    key: "content",
    hint: /template ids are not supported/,
  },
  {
    name: "no content and no template",
    notification: { to: "a@example.test", channel: "email" },
    key: "content",
  },

  {
    name: "attachments as a string",
    notification: { ...VALID, attachments: "x" },
    key: "attachments",
  },
  {
    name: "attachments as an object",
    notification: { ...VALID, attachments: {} },
    key: "attachments",
  },
  {
    name: "an attachment that is null",
    notification: withAttachments(null),
    key: "attachments[0]",
  },
  {
    name: "an attachment that is a string",
    notification: withAttachments("a.txt"),
    key: "attachments[0]",
  },
  {
    name: "an attachment with no filename",
    notification: withAttachments({ content: "YQ==" }),
    key: "attachments[0].filename",
  },
  {
    name: "an attachment filename that is a number",
    notification: withAttachments(attachment({ filename: 5 })),
    key: "attachments[0].filename",
  },
  {
    name: "an attachment with no content",
    notification: withAttachments({ filename: "a.txt" }),
    key: "attachments[0].content",
    hint: /base64/,
  },
  {
    name: "an attachment whose content is a Buffer",
    notification: withAttachments(attachment({ content: Buffer.from("a") })),
    key: "attachments[0].content",
    hint: /base64/,
  },
  {
    name: "an attachment whose content is the JSON form of a Buffer",
    notification: withAttachments(attachment({ content: { type: "Buffer", data: [97] } })),
    key: "attachments[0].content",
  },
  {
    name: "an attachment whose content is a number",
    notification: withAttachments(attachment({ content: 5 })),
    key: "attachments[0].content",
  },
  {
    name: "an attachment content_type that is a number",
    notification: withAttachments(attachment({ content_type: 5 })),
    key: "attachments[0].content_type",
  },
  {
    name: "an inline attachment",
    notification: withAttachments(attachment({ disposition: "inline" })),
    key: "attachments[0].disposition",
    hint: /inline/,
  },
  {
    name: "an attachment with a content id",
    notification: withAttachments(attachment({ id: "logo" })),
    key: "attachments[0].id",
  },
  {
    name: "the second attachment malformed",
    notification: withAttachments(attachment(), attachment({ content: 5 })),
    key: "attachments[1].content",
  },

  { name: "provider_data as a string", notification: withData("x"), key: "provider_data" },
  { name: "provider_data as a number", notification: withData(5), key: "provider_data" },
  { name: "provider_data as an array", notification: withData([]), key: "provider_data" },
  {
    name: "SendGrid's personalizations",
    notification: withData({ personalizations: [] }),
    key: "provider_data.personalizations",
  },
  {
    name: "a template id",
    notification: withData({ template_id: "tpl_1" }),
    key: "provider_data.template_id",
    hint: /template ids are not supported/,
  },
  {
    name: "the SDK's spelling replyTo",
    notification: withData({ replyTo: "a@example.test" }),
    key: "provider_data.replyTo",
    hint: /reply_to/,
  },
  {
    name: "the key constructor",
    notification: withData({ constructor: "x" }),
    key: "provider_data.constructor",
  },
  {
    name: "the key toString",
    notification: withData({ toString: "x" }),
    key: "provider_data.toString",
  },
  { name: "a JSON __proto__ key", notification: PROTO, key: "provider_data.__proto__" },

  { name: "cc as a number", notification: withData({ cc: 5 }), key: "provider_data.cc" },
  { name: "cc as a list of numbers", notification: withData({ cc: [1] }), key: "provider_data.cc" },
  { name: "bcc as an object", notification: withData({ bcc: {} }), key: "provider_data.bcc" },
  {
    name: "reply_to as a number",
    notification: withData({ reply_to: 5 }),
    key: "provider_data.reply_to",
  },
  {
    name: "headers as an array",
    notification: withData({ headers: [] }),
    key: "provider_data.headers",
  },
  {
    name: "headers as a string",
    notification: withData({ headers: "X-A: 1" }),
    key: "provider_data.headers",
  },
  {
    name: "a header whose value is a number",
    notification: withData({ headers: { "X-A": 1 } }),
    key: "provider_data.headers",
  },
  { name: "tags as a string", notification: withData({ tags: "a" }), key: "provider_data.tags" },
  {
    name: "a tag that is a string",
    notification: withData({ tags: ["a"] }),
    key: "provider_data.tags[0]",
  },
  {
    name: "a tag with no value",
    notification: withData({ tags: [{ name: "a" }] }),
    key: "provider_data.tags[0]",
  },
  {
    name: "the second tag malformed",
    notification: withData({
      tags: [
        { name: "a", value: "b" },
        { name: 1, value: "b" },
      ],
    }),
    key: "provider_data.tags[1]",
  },
  { name: "topic as a number", notification: withData({ topic: 5 }), key: "provider_data.topic" },
  {
    name: "batch_id as a number",
    notification: withData({ batch_id: 5 }),
    key: "provider_data.batch_id",
  },
  {
    name: "scheduled_at as a number",
    notification: withData({ scheduled_at: 5 }),
    key: "provider_data.scheduled_at",
  },
  {
    name: "scheduled_at as an object",
    notification: withData({ scheduled_at: {} }),
    key: "provider_data.scheduled_at",
  },
];
