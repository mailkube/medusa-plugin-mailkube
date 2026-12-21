import {
  ApiError,
  ConnectionError,
  MailkubeError,
  RateLimitError,
  ServerError,
} from "@mailkube/mailkube-node";
import { MedusaError } from "@medusajs/framework/utils";
import { describe, expect, it } from "vitest";

import { createClient } from "../src/config.js";
import { MailkubeNotificationError, refusal, toNotificationError } from "../src/errors.js";
import { API_KEY, pendingFetch, stubFetch, type StubResponse } from "./helpers.js";

const MESSAGE = { from: "a@example.test", to: "b@example.test", subject: "Hi", text: "x" };
const RETRY = "retry with the same idempotency_key if you passed one";

// Send through the real SDK against one canned answer and resolve with the error it raised.
async function sdkError(fetchImpl: typeof globalThis.fetch, timeoutMs?: number): Promise<unknown> {
  const client = createClient({
    channels: ["email"],
    api_key: API_KEY,
    fetch: fetchImpl,
    timeout_ms: timeoutMs,
  });
  return client.emails.send(MESSAGE).then(
    () => undefined,
    (error: unknown) => error,
  );
}

// The SDK error for an API answer.
function answered(status: number, name: string, headers: Record<string, string> = {}) {
  const response: StubResponse = {
    status,
    body: { name, message: `${name} happened` },
    headers: { "x-request-id": "req_1", ...headers },
  };
  return sdkError(stubFetch(response).fetch);
}

describe("toNotificationError: API answers", () => {
  it.each([
    [403, "invalid_api_key", MedusaError.Types.UNAUTHORIZED],
    [400, "missing_user_agent", MedusaError.Types.INVALID_DATA],
    [404, "template_not_found", MedusaError.Types.INVALID_DATA],
    [409, "invalid_idempotent_request", MedusaError.Types.CONFLICT],
    [422, "from_domain_not_allowed", MedusaError.Types.INVALID_DATA],
    [418, "teapot", MedusaError.Types.INVALID_DATA],
  ])("translates %i %s to a permanent %s error", async (status, name, type) => {
    const cause = await answered(status, name);
    const error = toNotificationError(cause);

    expect(error).toBeInstanceOf(MailkubeNotificationError);
    expect(MedusaError.isMedusaError(error)).toBe(true);
    expect(error).toMatchObject({
      name: "MailkubeNotificationError",
      type,
      code: name,
      permanent: true,
      errorName: name,
      requestId: "req_1",
      message: `Mailkube refused the message: ${name} happened (${name}, request req_1)`,
    });
    expect(error.cause).toBe(cause);
    expect((cause as ApiError).statusCode).toBe(status);
  });

  it.each([
    [409, "concurrent_idempotent_requests"],
    [500, "application_error"],
    [503, "application_error"],
  ])("translates %i %s to a transient error", async (status, name) => {
    const cause = await answered(status, name);
    const error = toNotificationError(cause);

    expect(error).toMatchObject({
      type: MedusaError.Types.UNEXPECTED_STATE,
      permanent: false,
      errorName: name,
      requestId: "req_1",
      message: `Mailkube could not send the message, ${RETRY}: ${name} happened (${name}, request req_1)`,
    });
    expect(error.cause).toBe(cause);
  });

  it("keeps the 5xx class as a ServerError cause", async () => {
    expect(await answered(503, "application_error")).toBeInstanceOf(ServerError);
  });

  it("puts the 429's Retry-After in the message and on the error", async () => {
    const cause = await answered(429, "rate_limit_exceeded", { "retry-after": "30" });
    expect(cause).toBeInstanceOf(RateLimitError);

    const error = toNotificationError(cause);
    expect(error).toMatchObject({
      type: MedusaError.Types.UNEXPECTED_STATE,
      permanent: false,
      retryAfter: 30,
      errorName: "rate_limit_exceeded",
      message: `Mailkube could not send the message, ${RETRY}, after 30s: rate_limit_exceeded happened (rate_limit_exceeded, request req_1)`,
    });
  });

  it.each([
    ["no header", {}],
    ["an unparseable one", { "retry-after": "soon" }],
  ])("leaves the after clause out of a 429 with %s", async (_label, headers) => {
    const error = toNotificationError(await answered(429, "rate_limit_exceeded", headers));

    expect(error.retryAfter).toBeUndefined();
    expect(error.message).toBe(
      `Mailkube could not send the message, ${RETRY}: rate_limit_exceeded happened (rate_limit_exceeded, request req_1)`,
    );
  });

  it("leaves the request id out of the message when the API sent none", async () => {
    const response: StubResponse = {
      status: 422,
      body: { name: "validation_error", message: "bad" },
    };
    const error = toNotificationError(await sdkError(stubFetch(response).fetch));

    expect(error.message).toBe("Mailkube refused the message: bad (validation_error)");
    expect(error.requestId).toBeUndefined();
  });
});

describe("toNotificationError: no answer", () => {
  it("translates a network failure to a transient error", async () => {
    const cause = await sdkError(() => Promise.reject(new TypeError("fetch failed")));
    expect(cause).toBeInstanceOf(ConnectionError);

    const error = toNotificationError(cause);
    expect(error).toMatchObject({ type: MedusaError.Types.UNEXPECTED_STATE, permanent: false });
    expect(error.message).toBe(
      `Mailkube could not be reached, ${RETRY}: ${(cause as Error).message}`,
    );
    expect(error.cause).toBe(cause);
  });

  it("translates the SDK's own timeout to a transient error", async () => {
    const cause = await sdkError(pendingFetch().fetch, 5);

    const error = toNotificationError(cause);
    expect(error).toMatchObject({ type: MedusaError.Types.UNEXPECTED_STATE, permanent: false });
    expect(error.message).toMatch(/^Mailkube could not be reached/);
    expect(error.cause).toBe(cause);
  });
});

describe("toNotificationError: other failures", () => {
  it("translates an SDK refusal made before any request to a permanent error", () => {
    const cause = new MailkubeError("idempotencyKey contains a non-ASCII character");

    expect(toNotificationError(cause)).toMatchObject({
      type: MedusaError.Types.INVALID_DATA,
      permanent: true,
      message: cause.message,
    });
  });

  it("translates a mapping exception to a permanent error", () => {
    const cause = new TypeError("Cannot read properties of null");
    const error = toNotificationError(cause);

    expect(error).toMatchObject({ permanent: true, message: cause.message });
    expect(error.cause).toBe(cause);
  });

  it("translates a thrown non-error value", () => {
    expect(toNotificationError("boom")).toMatchObject({
      type: MedusaError.Types.INVALID_DATA,
      permanent: true,
      message: "boom",
    });
  });

  it("passes a refusal through unchanged", () => {
    const cause = refusal("attachments[0].disposition", "only `attachment` is supported");

    expect(toNotificationError(cause)).toBe(cause);
  });

  it("builds a refusal that is permanent, an INVALID_DATA, and names the key", () => {
    expect(refusal("to", "must be a string")).toMatchObject({
      type: MedusaError.Types.INVALID_DATA,
      permanent: true,
      message: "to: must be a string",
    });
  });
});
