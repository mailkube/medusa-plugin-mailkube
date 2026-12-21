# Message mapping

The provider maps one Medusa notification to one `POST /emails`.

```mermaid
flowchart TD
    M["send(record)"] --> O{"a plain object?"}
    O -- no --> R1["refused"]
    O -- yes --> F{"a field the provider reads?"}
    F -- no --> I["ignored: Medusa's own bookkeeping"]
    F -- yes --> V{"the right shape?"}
    V -- no --> R2["refused, naming the key"]
    V -- yes --> C{"html or text present?"}
    C -- no --> R3["refused, naming the template"]
    C -- yes --> S["one POST /emails"]
```

A refusal is permanent, names the key and says what to do instead. Nothing is sent, and Medusa
marks the notification `failure`.

## Mapped

| Medusa field | Becomes |
| --- | --- |
| `to` | `to`, the string as given; the API parses it |
| `from` | `from`, trimmed; a blank value falls back to the `from` option |
| `content.subject`, `content.html`, `content.text` | `subject`, `html`, `text` |
| `attachments[]` | `{ filename, content, contentType }`, `content` a base64 string |
| `provider_data.cc`, `bcc`, `reply_to` | `cc`, `bcc`, `replyTo`; `reply_to` falls back to the option |
| `provider_data.headers`, `tags`, `topic`, `scheduled_at`, `batch_id` | The same fields in the SDK's spelling |
| the record's `id` | the `Idempotency-Key` header |

A value of `undefined`, `null` or `""` counts as unset and is left out. A notification with no `id`,
which only a direct call to `send` produces, sends no key.

## Not forwarded

| Medusa field | Why |
| --- | --- |
| `template` | Medusa stores it as a label. With `content` present it is ignored; without `html` or `text` the send is refused |
| `data` | Medusa stores it. Mailkube templates are unsupported, so there is nothing to render |
| `channel` | Routing is Medusa's, so the provider never reads it |

## Ignored

`idempotency_key`, `provider_id`, `trigger_type`, `resource_id`, `resource_type`, `receiver_id`,
`original_notification_id`, `external_id`, `status` and any other key of the record are the module's
own bookkeeping. They pass without effect.

## Refused

| Input | Why, and what to do |
| --- | --- |
| a `provider_data` key outside the eight above | Not mapped, so not silently dropped; `personalizations` and `template_id` get their own hint |
| `replyTo`, `scheduledAt`, `batchId` in `provider_data` | The keys are `reply_to`, `scheduled_at` and `batch_id` |
| an attachment with `disposition` other than `attachment` | The API has no inline disposition; send the image as a linked image or a normal attachment |
| an attachment with an `id` | The API has no content id |
| an attachment `content` that is not a string | Encode a Buffer with `buffer.toString("base64")` |
| `content` that is a string, or `provider_data` that is not an object | The wrong shape |
| `headers` that is an array or holds a non-string value | One string value per name |
| a notification with no `html` and no `text` | Render the content and pass it; Mailkube template ids are not supported |
| `constructor`, `toString` or a JSON `__proto__` key in `provider_data` | Unknown keys, refused like any other |

## API limits

The API's own limits apply and come back as its error names: 50 addresses in `to`
(`max_recipients_exceeded`), and a body scan that rejects a message linking to more than 20 domains
or to a blocklisted one (`body_content_rejected`, `link_reputation_blocked`).
