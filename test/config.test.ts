import { ConnectionError, MailkubeError, version as sdkVersion } from "@mailkube/mailkube-node";
import { afterEach, describe, expect, it, vi } from "vitest";

import { assertOptions, createClient, type MailkubeProviderOptions } from "../src/config.js";
import { version } from "../src/version.js";
import { API_KEY, BASE_URL, pendingFetch, stubFetch } from "./helpers.js";

const MESSAGE = { from: "a@example.test", to: "b@example.test", subject: "Hi", text: "x" };
const USER_AGENT = `mailkube-node/${sdkVersion} medusa-plugin-mailkube/${version}`;
const CHANNELS = ["email"];

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("createClient", () => {
  it("passes api_key and fetch to the SDK client", async () => {
    const stub = stubFetch();
    await createClient({ channels: CHANNELS, api_key: API_KEY, fetch: stub.fetch }).emails.send(
      MESSAGE,
    );

    expect(stub.calls).toHaveLength(1);
    expect(stub.calls[0]?.headers.Authorization).toBe(`Bearer ${API_KEY}`);
  });

  it("passes base_url to the SDK client", async () => {
    const stub = stubFetch();
    await createClient({
      channels: CHANNELS,
      api_key: API_KEY,
      base_url: "https://mail.example.test/v1/",
      fetch: stub.fetch,
    }).emails.send(MESSAGE);

    expect(stub.calls[0]?.url).toBe("https://mail.example.test/v1/emails");
  });

  it("passes timeout_ms to the SDK client", async () => {
    const stub = pendingFetch();
    const client = createClient({
      channels: CHANNELS,
      api_key: API_KEY,
      timeout_ms: 5,
      fetch: stub.fetch,
    });

    const error = await client.emails.send(MESSAGE).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ConnectionError);
    expect((error as ConnectionError).cause).toMatchObject({ name: "TimeoutError" });
  });

  it("omits unset options, so MAILKUBE_API_KEY and MAILKUBE_BASE_URL still apply", async () => {
    vi.stubEnv("MAILKUBE_API_KEY", "mk_test_env");
    vi.stubEnv("MAILKUBE_BASE_URL", "https://env.example.test/v1/");
    const stub = stubFetch();
    await createClient({ channels: CHANNELS, fetch: stub.fetch }).emails.send(MESSAGE);

    expect(stub.calls[0]?.headers.Authorization).toBe("Bearer mk_test_env");
    expect(stub.calls[0]?.url).toBe("https://env.example.test/v1/emails");
  });

  it("treats undefined, null and empty options as unset", async () => {
    vi.stubEnv("MAILKUBE_API_KEY", "mk_test_env");
    const stub = stubFetch();
    const options = { channels: CHANNELS, api_key: "", base_url: null, fetch: stub.fetch };
    await createClient(options as unknown as MailkubeProviderOptions).emails.send(MESSAGE);

    expect(stub.calls[0]?.headers.Authorization).toBe("Bearer mk_test_env");
    expect(stub.calls[0]?.url).toBe(`${BASE_URL}emails`);
  });

  it("uses the SDK's default base URL when nothing sets one", async () => {
    vi.stubEnv("MAILKUBE_BASE_URL", undefined);
    const stub = stubFetch();
    await createClient({ channels: CHANNELS, api_key: API_KEY, fetch: stub.fetch }).emails.send(
      MESSAGE,
    );

    expect(stub.calls[0]?.url).toBe(`${BASE_URL}emails`);
  });

  it("keeps from and reply_to off the client: they are defaults for the payload", async () => {
    const stub = stubFetch();
    const options = {
      channels: CHANNELS,
      api_key: API_KEY,
      from: "Acme <hello@acme.test>",
      reply_to: "support@acme.test",
      fetch: stub.fetch,
    };
    await createClient(options).emails.send(MESSAGE);

    expect(stub.calls[0]?.body).toEqual(MESSAGE);
  });

  it("identifies the provider after the SDK's own token in the User-Agent", async () => {
    const stub = stubFetch();
    await createClient({ channels: CHANNELS, api_key: API_KEY, fetch: stub.fetch }).emails.send(
      MESSAGE,
    );

    expect(stub.calls[0]?.headers["User-Agent"]).toBe(USER_AGENT);
  });

  it("ignores a userAgentSuffix smuggled in by an untyped caller", async () => {
    const stub = stubFetch();
    const options = {
      channels: CHANNELS,
      api_key: API_KEY,
      fetch: stub.fetch,
      userAgentSuffix: "other/1.0.0",
    };
    await createClient(options).emails.send(MESSAGE);

    expect(stub.calls[0]?.headers["User-Agent"]).toBe(USER_AGENT);
  });

  it("throws the SDK's MailkubeError naming MAILKUBE_API_KEY when there is no key", () => {
    vi.stubEnv("MAILKUBE_API_KEY", undefined);
    const options = { channels: CHANNELS, fetch: stubFetch().fetch };

    expect(() => createClient(options)).toThrow(MailkubeError);
    expect(() => createClient(options)).toThrow(/MAILKUBE_API_KEY/);
  });

  it("never echoes a key in the error", () => {
    vi.stubEnv("MAILKUBE_API_KEY", "");
    const options = { channels: CHANNELS, api_key: "", fetch: stubFetch().fetch };

    expect(() => createClient(options)).toThrow(/MAILKUBE_API_KEY/);
    expect(() => createClient({ ...options, api_key: "mk_bad\nkey" })).not.toThrow(/mk_bad/);
  });
});

describe("assertOptions", () => {
  const valid: Record<string, unknown> = { channels: CHANNELS, api_key: API_KEY };
  const problem = (options: unknown): string => {
    try {
      assertOptions(options);
    } catch (caught) {
      return (caught as Error).message;
    }
    return "";
  };

  it("accepts every documented option", () => {
    const all = {
      channels: ["email", "sms"],
      api_key: API_KEY,
      base_url: "https://mail.example.test/v1/",
      timeout_ms: 1000,
      from: "Acme <hello@acme.test>",
      reply_to: "support@acme.test",
      fetch: stubFetch().fetch,
    };

    expect(() => {
      assertOptions(all);
    }).not.toThrow();
  });

  it("accepts the channels alone: the key can come from the environment", () => {
    expect(() => {
      assertOptions({ channels: CHANNELS });
    }).not.toThrow();
  });

  it.each([
    ["undefined", undefined],
    ["null", null],
    ["a string", "mk_test"],
    ["an array", []],
  ])("refuses options that are %s", (_label, options) => {
    expect(problem(options)).toMatch(/options must be an object/);
  });

  it.each([
    ["absent", undefined],
    ["null", null],
    ["a string", "email"],
    ["empty", []],
    ["not strings", [1]],
    ["holding an empty name", [""]],
  ])("refuses channels that are %s, naming channels", (_label, channels) => {
    expect(problem({ ...valid, channels })).toMatch(/channels/);
  });

  it.each([
    ["apiKey", "api_key"],
    ["baseUrl", "base_url"],
    ["timeoutMs", "timeout_ms"],
    ["replyTo", "reply_to"],
  ])("refuses the SDK's name %s and suggests %s", (name, suggestion) => {
    const message = problem({ ...valid, [name]: "x" });

    expect(message).toContain(`"${name}"`);
    expect(message).toContain(`"${suggestion}"`);
  });

  it.each(["userAgentSuffix", "logger", "key", "domain", "constructor"])(
    "refuses the unknown option %s by name",
    (name) => {
      expect(problem({ ...valid, [name]: "x" })).toContain(`"${name}"`);
    },
  );

  it.each([
    ["api_key", 5],
    ["api_key", {}],
    ["base_url", true],
    ["from", ["a@example.test"]],
    ["reply_to", 7],
    ["timeout_ms", "30"],
    ["timeout_ms", 0],
    ["timeout_ms", Number.NaN],
    ["fetch", "not a function"],
  ])("refuses %s set to %j, naming the option", (name, value) => {
    expect(problem({ ...valid, [name]: value })).toContain(`"${name}"`);
  });
});
