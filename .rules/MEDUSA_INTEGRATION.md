# The Medusa realization

Load this alongside `.rules/INTEGRATION_CONTRACT.md` when touching the provider, the payload
mapping, the options, the error translation or the integration harness.

`INTEGRATION_CONTRACT.md` says what every mailkube framework integration does. This file says how
those rules land in Medusa 2, and records the places this package deviates.

## What belongs where

| File | Owns |
|---|---|
| `src/config.ts` | **the one config module**: `MailkubeProviderOptions`, `assertOptions` (the shape checks, `channels`, unknown keys refused) and `createClient` (the picked keys to `new Mailkube(...)`, unset omitted, the User-Agent suffix) |
| `src/unset.ts` | `isUnset` and `omitUndefined`: the one definition of "unset" (`undefined`, `null`, `""`) |
| `src/attachments.ts` | one Medusa attachment to an SDK `Attachment` |
| `src/refusals.ts` | `assertSendable(notification)`: the shape check of everything the provider reads and the refusals, before any request |
| `src/payload.ts` | **the one payload module**: the Medusa notification and the options to `SendEmailParams` |
| `src/errors.ts` | `MailkubeNotificationError`, `refusal()` and `toNotificationError()`: SDK errors to Medusa's error contract |
| `src/service.ts` | the adapter and the only file that holds the client and Medusa's base class: `validateOptions`, the constructor, `send` |
| `src/providers/mailkube/index.ts` | the `ModuleProvider` default export and the named exports |

Nothing else may build a client or map a message. The pure modules take and return plain values;
`@medusajs/framework` is imported by `service.ts`, `errors.ts` (for `MedusaError`) and the entry only.

## The extension point

A project lists the provider in the Notification Module's `providers` option with `resolve:
"medusa-plugin-mailkube/providers/mailkube"`, an `id` and `options`. Medusa's loader
(`@medusajs/modules-sdk`, `loadModuleProvider`) resolves the path with `require.resolve` from the
project directory, loads it with `import()`, takes `default ?? module`, requires `services`, and
calls `validateOptions(options)` on each service before registering it. The package's `exports` map
`"."` and `"./providers/*"` to the one CommonJS entry.

- The service is built lazily by the container at the first send, so a constructor error would
  surface there. Every option check belongs in `static validateOptions`, which runs at module load.
- `send(notification)` receives the whole record Medusa is about to persist, `{ id, ...entry,
  provider_id }`. Medusa's type omits `id`; the integration harness pins it (cases 2 and 13).
- No `plugins` entry is needed. The harness boots with and without one (cases 1 and 22).
- One provider per channel: Medusa refuses two on the same channel.

## Defaults

`from` is `notification.from` trimmed when not blank, else `options.from`. `reply_to` is
`provider_data.reply_to`, else `options.reply_to`. `undefined`, `null` and `""` count as unset.

## Mapping, refusals and the template rule

Every field of Medusa's notification is decided in `docs/message-mapping.md`: mapped, ignored (the
module's own bookkeeping), not forwarded (`data`), or refused.

- **Mailkube template ids are unsupported.** `template` is a label Medusa stores. With `content`
  present it is ignored; with no `html` and no `text` the send is refused, naming the template.
  `data` is stored by Medusa and never forwarded.
- A refusal rejects with a permanent `MailkubeNotificationError` naming the key, before any
  request, so a send never differs silently from what was asked. The `provider_data` key check is
  an own-key allowlist, so `constructor`, `toString` and a JSON `__proto__` key are refused.
- Refused: unknown `provider_data` keys (SendGrid's `personalizations` included), an attachment
  whose `disposition` is not `attachment` or that carries an `id`, a non-string attachment
  `content`, and a `content` or `provider_data` of the wrong shape.

## The error contract

Medusa keeps only an error's message: the module marks the notification `failure` and rethrows
`Failed to send notification with id <id>:\n<message>` as an `UNEXPECTED_STATE`, whatever the
provider threw. The provider therefore throws a `MedusaError` subclass (the contract, for callers of
`send` such as tests and wrappers) and starts the message with the class of the failure: `Mailkube
refused the message` (retrying the same message cannot succeed) or `Mailkube could not send the
message` (a retry may). `permanent`, `errorName`, `retryAfter` and `requestId` are for direct
callers; `instanceof` is not a supported check on a failed `createNotifications`.

Retrying is the application's: call `createNotifications` again with the same `idempotency_key` and
the same content. From `@medusajs/notification` 2.22.7 Medusa resends the same record under the same
`id`, which the provider sends as the `Idempotency-Key`, so a retry after a timeout cannot send
twice. Releases before 2.22.7 build a new `id` per call, which is why the peer floor is `^2.22.7`.

## The integration harness

`test/integration/app` is a minimal Medusa 2 project in TypeScript with its own `package.json` and
lockfile. Medusa's own `medusaIntegrationTestRunner` boots it under Jest against a throwaway
PostgreSQL, and the provider is installed from the packed tarball with `npm install --no-save`, so
Medusa resolves it through the package's `exports` as in a user's project. A mock Mailkube API
(`node:http`, `127.0.0.1:4010`) records every request; the real SDK sends real HTTP requests to it.

- Every `it` title starts `case <N>:`. `scripts/check-jest.mjs` reads Jest's JSON summary, never the
  exit code alone, and fails unless every test passed and exactly the commit's case count ran, each
  `case <N>:` once.
- `integration` runs the harness's lockfile on every Node CI runs. `integration-floor` pins the whole
  `@medusajs/*` family that shares `@medusajs/medusa`'s version at the peer floor with
  `scripts/pin-floor.mjs`, because pinning only `@medusajs/medusa` leaves a mixed tree whose class
  checks compare against the wrong copy. `scripts/check-floor.mjs` fails unless every package of that
  family reads the floor and exactly one `@medusajs/utils` and one `@medusajs/framework` exist.
- The runner creates and drops its own database per suite. Medusa restores a snapshot before every
  test, so a case that spans several calls holds them all inside its one `it`.
- The suite never contacts the real API and uses no real key.

## Deviations from the shared contract

Each is deliberate, and each is the kind of thing that gets "fixed" by someone who has not read
this file.

1. **A default export.** The mailkube SDKs export names only, so the public surface is explicit and
   tree-shakeable. Medusa's loader reads `default ?? module` and needs `services`, so the entry is the
   one file with a default; everything else is named.
2. **No webhook entry point** (`INTEGRATION_CONTRACT.md`, Webhooks). A provider has no route of its
   own, so a project receives delivery events in an API route with the SDK's `verify()`.
3. **The integration tests boot a real Medusa and a PostgreSQL**
   (`INTEGRATION_CONTRACT.md`, Tests, "must not require a real host application, a database").
   Every mailkube twin runs inside the platform it extends. The unit suite keeps the contract.
4. **The error type is Medusa's, and Medusa discards it.** The provider throws `MedusaError`
   subclasses and carries the class of the failure in the message prefix.
5. **An optional peer.** Medusa's plugin docs list Medusa packages as required `peerDependencies`.
   The peer is optional so a strict resolver never refuses the package, and the range stays wider
   (`^2.22.7`) than the exact dev pin (`2.25.0`) so every Medusa from the floor up satisfies it.

## Tests

Unit tests drive the **real SDK** over a stub `fetch` (`test/helpers.ts`), never a fake of the SDK:
a fake would keep passing after the SDK renamed a parameter this package passes. No live sending, no
real key, no network beyond the registry during installs.
