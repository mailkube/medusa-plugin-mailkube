# medusa-plugin-mailkube

[![CI](https://github.com/mailkube/medusa-plugin-mailkube/actions/workflows/ci.yml/badge.svg)](https://github.com/mailkube/medusa-plugin-mailkube/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/medusa-plugin-mailkube)](https://www.npmjs.com/package/medusa-plugin-mailkube)
[![Node](https://img.shields.io/node/v/medusa-plugin-mailkube)](package.json)
[![Medusa](https://img.shields.io/npm/dependency-version/medusa-plugin-mailkube/peer/@medusajs/framework)](package.json)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)
[![Code of Conduct](https://img.shields.io/badge/Contributor%20Covenant-2.1-purple.svg)](CODE_OF_CONDUCT.md)

The official [Mailkube](https://mailkube.com) notification provider for Medusa v2. Install the
package, add one provider block to `medusa-config.ts`, and every `createNotifications()` call you
already make for the `email` channel goes out through the Mailkube API, by way of the official SDK,
[`@mailkube/mailkube-node`](https://github.com/mailkube/mailkube-node).

## Install

```bash
npm install medusa-plugin-mailkube
```

```bash
yarn add medusa-plugin-mailkube
```

## Configure

Put the key and a sender in `.env`:

```bash
MAILKUBE_API_KEY=your-api-key
MAILKUBE_FROM="Acme <hello@yourdomain.com>"
```

Then list the provider under the Notification Module in `medusa-config.ts`:

```ts
import { defineConfig } from "@medusajs/framework/utils";

module.exports = defineConfig({
  modules: [
    {
      resolve: "@medusajs/medusa/notification",
      options: {
        providers: [
          {
            resolve: "medusa-plugin-mailkube/providers/mailkube",
            id: "mailkube",
            options: {
              channels: ["email"],
              api_key: process.env.MAILKUBE_API_KEY,
              from: process.env.MAILKUBE_FROM,
            },
          },
        ],
      },
    },
  ],
});
```

Put `from` on a domain verified in Mailkube. Medusa takes one provider per channel, so remove
`email` from the `channels` of any provider that already lists it. Without `api_key` the provider
reads `MAILKUBE_API_KEY`, and a missing key stops Medusa at startup with an error that names it.

## Send

```ts
const notifications = container.resolve(Modules.NOTIFICATION);

await notifications.createNotifications({
  to: "customer@example.com",
  channel: "email",
  template: "order-placed",
  data: { order_id: "order_01" },
  content: {
    subject: "Your order is confirmed",
    html: "<p>Thanks for your order.</p>",
    text: "Thanks for your order.",
  },
  idempotency_key: "order_01-placed",
});
```

Mailkube receives `content`. Medusa keeps `template` and `data` on the notification record and the
provider forwards neither. The record's `external_id` is the Mailkube message id. Pass an
`idempotency_key` on every send: it is what makes a retry safe.

## Templates

Mailkube template ids are not supported here. Render the content in your subscriber or workflow,
with any engine, and pass it as `content`. A notification with a `template` and no `html` or `text`
is refused, and the message names the template. [docs/rendering-content.md](docs/rendering-content.md)
has a subscriber that renders and sends.

## Mailkube features on a message

`provider_data` carries what only Mailkube has:

```ts
await notifications.createNotifications({
  to: "customer@example.com",
  channel: "email",
  content: { subject: "Your order shipped", text: "It is on its way." },
  provider_data: {
    cc: ["support@yourdomain.com"],
    tags: [{ name: "kind", value: "shipping" }],
    scheduled_at: "2026-12-24T09:00:00Z",
  },
});
```

The keys are `cc`, `bcc`, `reply_to`, `headers`, `tags`, `topic`, `scheduled_at` and `batch_id`.
Medusa records a scheduled message as `success` once Mailkube has accepted it, which is before it is
sent. [docs/mailkube-features.md](docs/mailkube-features.md) covers each key.

## What it refuses

A send never differs from what you asked for, so the provider refuses what Mailkube cannot honour
before it makes a request, and the message names the key. Four refusals come up first:

- a key under `provider_data` the provider does not map, SendGrid's `personalizations` included;
- an inline attachment, because the API's attachments carry no content id;
- a notification with no `html` and no `text` in its `content`;
- a `content` that is a string, not an object. An attachment's `content` is a base64 string.

[docs/message-mapping.md](docs/message-mapping.md) lists every field.

## Errors and retries

Medusa keeps only the message of an error. The provider starts it with the class of the failure:
`Mailkube refused the message` will fail again however often you send it, and `Mailkube could not
send the message` may succeed on a retry. To retry, call `createNotifications` again with the same
`idempotency_key` and the same content. Medusa reuses the failed record, the notification's id
travels as the `Idempotency-Key`, and a message Mailkube had already accepted is not sent twice.
The provider retries nothing itself. [docs/errors.md](docs/errors.md) has the table.

## Coming from another provider

The option names `channels`, `api_key` and `from` are the ones Medusa's SendGrid provider uses, so
the block above replaces it line for line. What changes is in the content and in `provider_data`.

| You had | Now |
| --- | --- |
| A SendGrid `template` id with `data` | Render the content and pass it as `content` |
| SendGrid keys in `provider_data`, such as `personalizations` | Refused by name; use `cc`, `bcc`, `reply_to`, `headers`, `tags`, `topic` |
| Retries by calling `createNotifications` again | The same, with the same `idempotency_key` |

## Requirements

Medusa 2.22.7 or later (`@medusajs/framework ^2.22.7`, an optional peer dependency) and Node.js
22.22.0 or later. Medusa 2.22.7 is the first release that keeps a notification's id when you retry
it, which the retry above relies on.

## Documentation

The [Mailkube docs page for Medusa](https://docs.mailkube.com/sdks/medusa) covers setup from the
Mailkube side. The pages below live in this repository.

- [How it works](docs/how-it-works.md): the path of one email, and the module map.
- [Configuration](docs/configuration.md): options, environment variables, senders.
- [Message mapping](docs/message-mapping.md): every field, and what becomes of it.
- [Rendering content](docs/rendering-content.md): sending without Mailkube templates.
- [Mailkube features](docs/mailkube-features.md): tags, topics, scheduling, idempotency.
- [Errors](docs/errors.md): the error table, and retrying safely.
- [Troubleshooting](docs/troubleshooting.md): the errors you are likely to meet first.

## Telemetry

None. The provider adds its own name and version to the SDK's `User-Agent`, so Mailkube can tell
which package sent a message, and sends nothing else.

## Delivery events

Bounces, complaints, opens and clicks reach you as webhooks. Verify them in an API route with the
SDK's `verify()`, described in the
[`@mailkube/mailkube-node` README](https://github.com/mailkube/mailkube-node#verify-webhooks).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the development setup and the gates every change must
pass, and [`.rules/MEDUSA_INTEGRATION.md`](.rules/MEDUSA_INTEGRATION.md) before changing how a field
is mapped. Security issues: see [SECURITY.md](SECURITY.md).

## License

[Apache-2.0](LICENSE) © 2026 Mail Tactic Corporation
