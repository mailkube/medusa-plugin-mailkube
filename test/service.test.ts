import { MedusaError, Modules } from "@medusajs/framework/utils";
import { afterEach, describe, expect, it, vi } from "vitest";

import { MailkubeNotificationError } from "../src/errors.js";
import entry, {
  MailkubeNotificationProviderService,
  version,
} from "../src/providers/mailkube/index.js";
import { API_KEY, medusaNotification, stubFetch, type StubResponse } from "./helpers.js";
import { REFUSAL_CASES, VALID } from "./refusal-cases.js";

const OPTIONS = { channels: ["email"], from: "Acme <hello@acme.test>", reply_to: "help@acme.test" };

afterEach(() => {
  vi.unstubAllEnvs();
});

// A service over a stub fetch.
function setup(response: StubResponse | StubResponse[] = {}) {
  const stub = stubFetch(response);
  const service = new MailkubeNotificationProviderService(
    {},
    { ...OPTIONS, api_key: API_KEY, fetch: stub.fetch },
  );
  return { service, stub };
}

// What validateOptions throws for these options, or undefined when it accepts them.
function validation(options: unknown): MedusaError | undefined {
  try {
    MailkubeNotificationProviderService.validateOptions(options as Record<string, unknown>);
  } catch (error) {
    return error as MedusaError;
  }
  return undefined;
}

describe("the entry", () => {
  it("default-exports the module provider Medusa's loader reads", () => {
    expect(entry.module).toBe(Modules.NOTIFICATION);
    expect(entry.services).toEqual([MailkubeNotificationProviderService]);
  });

  it("exports the version beside it", () => {
    expect(version).toMatch(/^\d+\.\d+\.\d+/);
  });
});

describe("identifier", () => {
  it("is notification-mailkube", () => {
    expect(MailkubeNotificationProviderService.identifier).toBe("notification-mailkube");
  });
});

describe("validateOptions", () => {
  it("accepts a block with a key", () => {
    expect(validation({ ...OPTIONS, api_key: API_KEY })).toBeUndefined();
  });

  it("accepts a block with no key when the environment holds one", () => {
    vi.stubEnv("MAILKUBE_API_KEY", "mk_test_env");

    expect(validation({ channels: ["email"] })).toBeUndefined();
  });

  it.each([
    ["no options at all", undefined, /options must be an object/],
    ["no channels", { api_key: API_KEY }, /"channels"/],
    ["empty channels", { api_key: API_KEY, channels: [] }, /"channels"/],
    ["the SDK's spelling", { api_key: API_KEY, channels: ["email"], apiKey: "x" }, /"api_key"/],
    ["an unknown option", { api_key: API_KEY, channels: ["email"], domain: "x" }, /"domain"/],
    [
      "a mistyped option",
      { api_key: API_KEY, channels: ["email"], timeout_ms: "9" },
      /"timeout_ms"/,
    ],
  ])("refuses %s as INVALID_DATA, naming the option", (_label, options, naming) => {
    const error = validation(options);

    expect(error).toBeInstanceOf(MedusaError);
    expect(error?.type).toBe(MedusaError.Types.INVALID_DATA);
    expect(error?.message).toMatch(naming);
  });

  it("refuses a missing key, naming api_key and MAILKUBE_API_KEY", () => {
    vi.stubEnv("MAILKUBE_API_KEY", undefined);
    const error = validation({ channels: ["email"] });

    expect(error?.type).toBe(MedusaError.Types.INVALID_DATA);
    expect(error?.message).toContain("api_key");
    expect(error?.message).toContain("MAILKUBE_API_KEY");
  });

  it("never echoes a key it refuses", () => {
    const error = validation({ channels: ["email"], api_key: "mk_secret\nvalue" });

    expect(error?.type).toBe(MedusaError.Types.INVALID_DATA);
    expect(error?.message).not.toContain("mk_secret");
  });
});

describe("construction", () => {
  it("builds one client per instance: two instances, two keys", async () => {
    const first = stubFetch();
    const second = stubFetch();
    const a = new MailkubeNotificationProviderService(
      {},
      { ...OPTIONS, api_key: "mk_test_a", fetch: first.fetch },
    );
    const b = new MailkubeNotificationProviderService(
      {},
      { ...OPTIONS, api_key: "mk_test_b", fetch: second.fetch },
    );

    await a.send(VALID);
    await b.send(VALID);
    await a.send(VALID);

    expect(first.calls.map((call) => call.headers.Authorization)).toEqual([
      "Bearer mk_test_a",
      "Bearer mk_test_a",
    ]);
    expect(second.calls.map((call) => call.headers.Authorization)).toEqual(["Bearer mk_test_b"]);
  });
});

describe("send", () => {
  it("resolves with the Mailkube message id, as Medusa's external_id", async () => {
    const { service } = setup({ body: { id: "em_42", message_id: "<em_42@mailkube>" } });

    await expect(service.send(VALID)).resolves.toEqual({ id: "em_42" });
  });

  it("makes one request with the defaults, the content and the notification id as the key", async () => {
    const { service, stub } = setup();
    await service.send(medusaNotification({ id: "noti_01JABC" }));

    expect(stub.calls).toHaveLength(1);
    expect(stub.calls[0]).toMatchObject({
      url: "https://api.mailkube.com/mta/v1/emails",
      method: "POST",
      body: {
        from: "Acme <hello@acme.test>",
        reply_to: "help@acme.test",
        to: "customer@example.test",
        subject: "Your order is confirmed",
        html: "<p>Thanks</p>",
        text: "Thanks",
      },
    });
    expect(stub.calls[0]?.headers["Idempotency-Key"]).toBe("noti_01JABC");
    expect(stub.calls[0]?.headers["User-Agent"]).toMatch(
      new RegExp(`^mailkube-node/\\S+ medusa-plugin-mailkube/${version}$`),
    );
  });

  it("sends whatever the channel is called: routing is Medusa's", async () => {
    const { service, stub } = setup();
    await service.send(medusaNotification({ channel: "transactional" }));

    expect(stub.calls).toHaveLength(1);
  });

  it("resolves for a scheduled message, which Medusa then records as a success", async () => {
    const { service } = setup({
      status: 202,
      body: { id: "em_s", status: "scheduled", scheduled_at: "2026-12-24T09:00:00Z" },
    });

    await expect(
      service.send(medusaNotification({ provider_data: { scheduled_at: "2026-12-24T09:00:00Z" } })),
    ).resolves.toEqual({ id: "em_s" });
  });

  it("resolves for a replayed answer", async () => {
    const { service } = setup({
      body: { id: "em_r", message_id: "<em_r@mailkube>" },
      headers: { "Idempotent-Replayed": "true" },
    });

    await expect(service.send(VALID)).resolves.toEqual({ id: "em_r" });
  });

  it("rejects an API refusal with a permanent Medusa error that Medusa will reduce to its message", async () => {
    const { service } = setup({
      status: 403,
      body: { name: "invalid_api_key", message: "Key refused" },
      headers: { "x-request-id": "req_9" },
    });
    const error = await service.send(VALID).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(MailkubeNotificationError);
    expect(error).toMatchObject({
      permanent: true,
      type: MedusaError.Types.UNAUTHORIZED,
      message: "Mailkube refused the message: Key refused (invalid_api_key, request req_9)",
    });
  });

  it("rejects a transient failure with the retry guidance", async () => {
    const { service } = setup({
      status: 503,
      body: { name: "application_error", message: "down" },
    });

    await expect(service.send(VALID)).rejects.toThrow(
      /^Mailkube could not send the message, retry with the same idempotency_key if you passed one/,
    );
  });

  it("rejects a TypeError inside the mapping as a provider error, never as a raw exception", async () => {
    const { service, stub } = setup();
    const content = { html: "<p>x</p>" };
    Object.defineProperty(content, "subject", {
      enumerable: true,
      get() {
        throw new TypeError("Cannot read properties of null");
      },
    });
    const error = await service.send({ ...VALID, content }).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(MailkubeNotificationError);
    expect(error).toMatchObject({ permanent: true, message: "Cannot read properties of null" });
    expect(stub.calls).toHaveLength(0);
  });

  it.each(REFUSAL_CASES)(
    "refuses $name before any request, naming $key",
    async ({ notification, key }) => {
      const { service, stub } = setup();
      const error = await service.send(notification as never).catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(MailkubeNotificationError);
      expect(error).toMatchObject({ permanent: true, type: MedusaError.Types.INVALID_DATA });
      expect((error as Error).message).toContain(key);
      expect(stub.calls).toHaveLength(0);
    },
  );
});

// Each example the README and docs/ show is sent here exactly as written, with the id Medusa adds.
describe("documentation examples", () => {
  it("README, Send: content, template and data, an idempotency key", async () => {
    const { service, stub } = setup();

    await service.send(
      medusaNotification({
        id: "noti_readme",
        to: "customer@example.com",
        template: "order-placed",
        data: { order_id: "order_01" },
        content: {
          subject: "Your order is confirmed",
          html: "<p>Thanks for your order.</p>",
          text: "Thanks for your order.",
        },
        idempotency_key: "order_01-placed",
      }),
    );

    expect(stub.calls[0]?.body).toEqual({
      from: "Acme <hello@acme.test>",
      reply_to: "help@acme.test",
      to: "customer@example.com",
      subject: "Your order is confirmed",
      html: "<p>Thanks for your order.</p>",
      text: "Thanks for your order.",
    });
  });

  it("README, Mailkube features: cc, tags and scheduled_at", async () => {
    const { service, stub } = setup({ status: 202, body: { id: "em_s", status: "scheduled" } });

    await service.send(
      medusaNotification({
        to: "customer@example.com",
        template: undefined,
        content: { subject: "Your order shipped", text: "It is on its way." },
        provider_data: {
          cc: ["support@yourdomain.com"],
          tags: [{ name: "kind", value: "shipping" }],
          scheduled_at: "2026-12-24T09:00:00Z",
        },
      }),
    );

    expect(stub.calls[0]?.body).toMatchObject({
      cc: ["support@yourdomain.com"],
      tags: [{ name: "kind", value: "shipping" }],
      scheduled_at: "2026-12-24T09:00:00Z",
    });
  });

  it("docs, Mailkube features: tags and a topic", async () => {
    const { service, stub } = setup();

    await service.send(
      medusaNotification({
        content: { subject: "Your order shipped", text: "It is on its way." },
        provider_data: { tags: [{ name: "kind", value: "shipping" }], topic: "orders" },
        idempotency_key: "order_01-shipped",
      }),
    );

    expect(stub.calls[0]?.body).toMatchObject({
      tags: [{ name: "kind", value: "shipping" }],
      topic: "orders",
    });
  });

  it("docs, Rendering content: a rendered subject, html and text beside a template label", async () => {
    const { service, stub } = setup();

    await service.send(
      medusaNotification({
        to: "reset@example.com",
        template: "reset-password",
        content: { subject: "Reset your password", html: "<p>token</p>", text: "token" },
      }),
    );

    expect(stub.calls[0]?.body).toMatchObject({
      to: "reset@example.com",
      subject: "Reset your password",
    });
    expect(stub.calls[0]?.body).not.toHaveProperty("template");
  });
});
