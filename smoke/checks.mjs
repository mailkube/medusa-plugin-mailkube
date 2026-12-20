// The smoke checks, shared by the ESM and CommonJS entry points.
//
// These run against the PACKED TARBALL installed into a scratch project, not against `src/`, so
// they exercise exactly what a Medusa project installs: the exports map and the built output.
//
//   - `version`  the build baked in the version instead of reading package.json at runtime
//   - `resolve`  Medusa's `resolveFromProject` finds the provider path through the exports map
//   - `shape`    the default export is the module provider Medusa's loader reads
//   - `options`  `validateOptions` refuses a block with no `channels`
//   - `send`     one notification goes out as one request, keyed by the notification id

import { createRequire } from "node:module";

/**
 * Throw unless the condition holds.
 * @param {unknown} condition - What must be true.
 * @param {string} message - What went wrong if it is not.
 */
export function assert(condition, message) {
  if (!condition) {
    throw new Error(`smoke check failed: ${message}`);
  }
}

/**
 * Resolve the provider path the way Medusa does: `require.resolve` from the project directory.
 * @returns {string} The resolved file.
 */
function resolveProvider() {
  const projectRequire = createRequire(`${process.cwd()}/`);
  return projectRequire.resolve("medusa-plugin-mailkube/providers/mailkube", {
    paths: [process.cwd()],
  });
}

/**
 * The module provider, wherever the entry's default export landed: the ESM namespace of a CommonJS
 * file wraps `module.exports` in `default`, and `require()` returns `module.exports` itself.
 * @param {Record<string, any>} pkg - The module namespace of the installed package.
 * @returns {{ module: string, services: any[] }} The module provider.
 */
function providerOf(pkg) {
  return pkg.default?.services ? pkg.default : pkg.default.default;
}

/**
 * Send one notification through the installed service against a stub fetch.
 * @param {any} Service - The installed notification service class.
 * @returns {Promise<void>}
 */
async function checkSend(Service) {
  const calls = [];
  const fetch = (url, init) => {
    calls.push({ url: String(url), headers: init.headers, body: JSON.parse(init.body) });
    return Promise.resolve(
      new Response(JSON.stringify({ id: "em_smoke", message_id: "<em_smoke@mailkube>" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
  };
  const service = new Service({}, { channels: ["email"], api_key: "mk_test_smoke", fetch });
  const result = await service.send({
    id: "noti_smoke",
    to: "a@example.test",
    from: "Acme <hello@example.test>",
    channel: "email",
    template: "smoke",
    content: { subject: "Hi", text: "x" },
  });
  assert(result.id === "em_smoke", `send resolved ${JSON.stringify(result)}`);
  assert(calls.length === 1, `send made ${String(calls.length)} requests`);
  assert(calls[0].body.subject === "Hi", "the subject did not reach the wire");
  const key = new Headers(calls[0].headers).get("Idempotency-Key");
  assert(key === "noti_smoke", `Idempotency-Key was ${key}`);
}

/**
 * Run every check against an installed copy of the package.
 * @param {Record<string, any>} pkg - The module namespace of the installed package.
 * @param {string} expectedVersion - The version the installed package.json declares.
 * @returns {Promise<string>} A one-line summary, for the CI log.
 */
export async function runChecks(pkg, expectedVersion) {
  assert(
    pkg.version === expectedVersion,
    `reported version ${pkg.version} is not the installed version ${expectedVersion}`,
  );
  const resolved = resolveProvider();
  assert(
    resolved.endsWith("dist/providers/mailkube/index.cjs"),
    `provider resolved to ${resolved}`,
  );
  const provider = providerOf(pkg);
  assert(provider.module === "notification", `module is ${provider.module}`);
  assert(provider.services.length === 1, `${String(provider.services.length)} services`);
  const [Service] = provider.services;
  assert(Service.identifier === "notification-mailkube", `identifier ${Service.identifier}`);
  assert(
    Service === pkg.MailkubeNotificationProviderService,
    "the named export is not the service the provider registers",
  );
  assert(
    (() => {
      try {
        Service.validateOptions({ api_key: "mk_test_smoke" });
        return false;
      } catch (error) {
        return error?.type === "invalid_data" && /channels/.test(error.message);
      }
    })(),
    "validateOptions did not refuse a block with no channels",
  );
  await checkSend(Service);
  return `medusa-plugin-mailkube ${pkg.version}: all smoke checks passed`;
}
