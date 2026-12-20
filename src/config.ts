/**
 * The one config module: provider options to the SDK client.
 *
 * Nothing else builds a client. An unset option is omitted rather than passed as `undefined`, so
 * the SDK's own environment fallbacks (`MAILKUBE_API_KEY`, `MAILKUBE_BASE_URL`) and validation
 * apply unchanged; this package re-validates nothing the SDK validates.
 */
import { Mailkube, type ClientOptions } from "@mailkube/mailkube-node";

import { isUnset } from "./unset.js";
import { version } from "./version.js";

/**
 * The `options` of the provider block in the Notification Module's `providers` array.
 *
 * Names are `snake_case`, as Medusa's own provider options are. `api_key`, `base_url`, `timeout_ms`
 * and `fetch` are the SDK client's options of the same meaning, with the SDK's documentation;
 * `from` and `reply_to` are the defaults a notification may override. Two accounts are two
 * providers in two Medusa applications.
 */
export interface MailkubeProviderOptions {
  /** The channels this provider serves. Medusa reads them, and takes one provider per channel. */
  channels: string[];
  /** The API key. Falls back to the `MAILKUBE_API_KEY` environment variable. */
  api_key?: string;
  /** The API base URL. Falls back to `MAILKUBE_BASE_URL`, then the SDK's built-in default. */
  base_url?: string;
  /** Per-request timeout in milliseconds. */
  timeout_ms?: number;
  /** The sender when a notification has none, on a domain verified in Mailkube. */
  from?: string;
  /** The reply-to address when a notification has none. */
  reply_to?: string;
  /** A `fetch` implementation to use instead of the global one, for a proxy or a test. */
  fetch?: typeof globalThis.fetch;
}

type OptionName = keyof MailkubeProviderOptions;

/** The options that go to the SDK client, and the SDK's name for each. */
const CLIENT_OPTIONS = {
  api_key: "apiKey",
  base_url: "baseUrl",
  timeout_ms: "timeoutMs",
  fetch: "fetch",
} as const satisfies Partial<Record<OptionName, keyof ClientOptions>>;

/** The SDK's spelling of an option, mapped to the one this provider takes. */
const SDK_SPELLINGS: ReadonlyMap<string, OptionName> = new Map([
  ["apiKey", "api_key"],
  ["baseUrl", "base_url"],
  ["timeoutMs", "timeout_ms"],
  ["replyTo", "reply_to"],
]);

const isOptionalString = (value: unknown): boolean => isUnset(value) || typeof value === "string";

/** What each option accepts, as a check and the words naming it in a refusal. */
const OPTION_RULES: Record<OptionName, { accepts: (value: unknown) => boolean; expects: string }> =
  {
    channels: {
      accepts: (value) =>
        Array.isArray(value) &&
        value.length > 0 &&
        value.every((name) => typeof name === "string" && name !== ""),
      expects: 'a non-empty array of channel names, such as ["email"]',
    },
    api_key: { accepts: isOptionalString, expects: "a string" },
    base_url: { accepts: isOptionalString, expects: "a string" },
    timeout_ms: {
      accepts: (value) =>
        isUnset(value) || (typeof value === "number" && Number.isFinite(value) && value > 0),
      expects: "a positive number of milliseconds",
    },
    from: { accepts: isOptionalString, expects: "a string" },
    reply_to: { accepts: isOptionalString, expects: "a string" },
    fetch: {
      accepts: (value) => isUnset(value) || typeof value === "function",
      expects: "a function",
    },
  };

const RULES: ReadonlyMap<string, (typeof OPTION_RULES)[OptionName]> = new Map(
  Object.entries(OPTION_RULES),
);

/**
 * Refuse a provider options bag that cannot work, naming the option at fault.
 *
 * Medusa hands the provider the whole `options` object, so a typo would otherwise vanish: any key
 * outside the documented ones is refused, and the SDK's own spelling gets a hint.
 * @param options - What the provider block carries.
 * @throws {TypeError} For options that are not an object, a missing or empty `channels`, an
 * unknown option or an option of the wrong type.
 */
export function assertOptions(options: unknown): asserts options is MailkubeProviderOptions {
  if (typeof options !== "object" || options === null || Array.isArray(options)) {
    throw new TypeError('Mailkube provider options must be an object with at least "channels".');
  }
  const bag = options as Record<string, unknown>;
  for (const name of Object.keys(bag)) {
    if (!RULES.has(name)) {
      const suggestion = SDK_SPELLINGS.get(name);
      const hint = suggestion === undefined ? "" : `: did you mean "${suggestion}"?`;
      throw new TypeError(`Unknown Mailkube provider option "${name}"${hint}`);
    }
  }
  for (const [name, rule] of RULES) {
    if (!rule.accepts(bag[name])) {
      throw new TypeError(`Mailkube provider option "${name}" must be ${rule.expects}.`);
    }
  }
}

/**
 * Build the SDK client a provider sends through.
 * @param options - The provider options, already checked by `assertOptions`.
 * @returns The client.
 * @throws {MailkubeError} When no API key is set, from the option or `MAILKUBE_API_KEY`.
 */
export function createClient(options: MailkubeProviderOptions): Mailkube {
  const picked = Object.entries(CLIENT_OPTIONS)
    .filter(([name]) => !isUnset(options[name as keyof typeof CLIENT_OPTIONS]))
    .map(([name, sdkName]) => [sdkName, options[name as keyof typeof CLIENT_OPTIONS]]);
  return new Mailkube({
    ...(Object.fromEntries(picked) as ClientOptions),
    userAgentSuffix: `medusa-plugin-mailkube/${version}`,
  });
}
