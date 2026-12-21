# Mailkube features

What only Mailkube has goes under the notification's `provider_data`. A key outside this list is
refused.

| Key | Meaning |
| --- | --- |
| `cc`, `bcc` | A string or a list of strings |
| `reply_to` | A string or a list of strings; wins over the `reply_to` option |
| `headers` | Custom headers, one string value per name |
| `tags` | A list of `{ name, value }` forwarded to Mailkube |
| `topic` | The mailing-list topic slug the send is attributed to |
| `scheduled_at` | Send later: an ISO 8601 string or a `Date` |
| `batch_id` | A label grouping scheduled sends |

```ts
await notifications.createNotifications({
  to: "customer@example.com",
  channel: "email",
  content: { subject: "Your order shipped", text: "It is on its way." },
  provider_data: {
    tags: [{ name: "kind", value: "shipping" }],
    topic: "orders",
  },
  idempotency_key: "order_01-shipped",
});
```

## Scheduling

A scheduled message is accepted now and sent later. Medusa marks the notification `success` when the
API accepts it, which is before the message is sent, and `external_id` holds the scheduled message's
id. Manage it afterwards with the SDK: `client.scheduledEmails.get`, `update` and `cancel`, and
`client.scheduledEmails.batches` for everything sharing a `batch_id`.

```mermaid
sequenceDiagram
    participant App as Your code
    participant NM as Notification Module
    participant P as Provider
    participant API as Mailkube API

    App->>NM: createNotifications with scheduled_at and batch_id
    NM->>P: send(record)
    P->>API: POST /emails with scheduled_at and batch_id
    API-->>P: accepted, scheduled
    P-->>NM: id
    NM->>NM: external_id is the scheduled id, mark success
    App->>API: scheduledEmails.cancel(id), through the SDK
    API-->>App: canceled
```

## Idempotency

Medusa creates the notification record before it calls the provider, and the provider sends the
record's `id` as the `Idempotency-Key` header. A retry of a failed notification with the same
`idempotency_key` reuses the record, so it reuses the key: if Mailkube had accepted the first
attempt, the API replays its answer for 24 hours and sends nothing. Medusa never resends a
notification that ended `success`.

Resend identical content. The same key with a different body is answered 409
`invalid_idempotent_request`, which the provider reports as a refusal. The first attempt may have
been accepted, so check Mailkube before you send the changed content under a new key.

A notification created with no `idempotency_key` gets a new record and a new `id` on every call, so
nothing links two attempts. Pass one on every send.
