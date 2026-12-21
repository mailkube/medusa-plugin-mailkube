# Errors

A failed `send()` rejects with a `MailkubeNotificationError`, a `MedusaError`.

Medusa keeps only an error's message. The Notification Module marks the notification `failure` and
rethrows `Failed to send notification with id <id>:` followed by the message, as an
`UNEXPECTED_STATE`, whatever the provider threw. So the message starts with the class of the
failure, and that start is what your code reads after a failed `createNotifications`:

- `Mailkube refused the message` will fail again however often you send it.
- `Mailkube could not send the message` or `Mailkube could not be reached` may succeed on a retry.

| Field | Meaning |
| --- | --- |
| `message` | The class of the failure, the API's reason, its error name and the request id |
| `type` | A `MedusaError` type: `INVALID_DATA`, `UNAUTHORIZED`, `CONFLICT` or `UNEXPECTED_STATE` |
| `permanent` | `true` when sending the same message again gets the same answer |
| `errorName` | The API's error name, such as `from_domain_not_allowed`; also the error's `code` |
| `retryAfter` | On a 429, the seconds to wait |
| `requestId` | The API's request id, for support |
| `cause` | The SDK error it was translated from |

The fields are for code that calls the service's `send` directly, such as a test or a wrapper. After
a failed `createNotifications` Medusa has reduced the error to its message, and `instanceof` tells
you nothing.

```mermaid
flowchart TD
    E["the send failed"] --> R{"refused before any request?"}
    R -- yes --> P1["permanent: INVALID_DATA, the key named"]
    R -- no --> A{"the API answered?"}
    A -- no --> N["Mailkube could not be reached: transient"]
    A -- yes --> T{"429, 5xx or concurrent idempotent request?"}
    T -- yes --> TR["Mailkube could not send the message: transient"]
    T -- no --> PE["Mailkube refused the message: permanent"]
```

| What happened | `permanent` | `type` | Message starts |
| --- | --- | --- | --- |
| A refused field, or a value the SDK cannot send | `true` | `INVALID_DATA` | the key and the reason |
| 403 `invalid_api_key` | `true` | `UNAUTHORIZED` | `Mailkube refused the message` |
| Any other 4xx, such as 422 `from_domain_not_allowed` | `true` | `INVALID_DATA` | `Mailkube refused the message` |
| 409 `invalid_idempotent_request` | `true` | `CONFLICT` | `Mailkube refused the message` |
| 409 `concurrent_idempotent_requests` | `false` | `UNEXPECTED_STATE` | `Mailkube could not send the message` |
| 429 `rate_limit_exceeded`, with `retryAfter` | `false` | `UNEXPECTED_STATE` | `Mailkube could not send the message`, then `after <n>s` |
| 5xx | `false` | `UNEXPECTED_STATE` | `Mailkube could not send the message` |
| The network failed or the request timed out | `false` | `UNEXPECTED_STATE` | `Mailkube could not be reached` |

## Retrying safely

Call `createNotifications` again with the same `idempotency_key` and the same content. Medusa reuses
the failed record under its own `id` (from `@medusajs/notification` 2.22.7), the provider sends that
`id` as the `Idempotency-Key`, and the call resolves without a value: the record is the answer.

```mermaid
sequenceDiagram
    participant App as Your code
    participant NM as Notification Module
    participant P as Provider
    participant API as Mailkube API

    App->>NM: createNotifications, idempotency_key order-1
    NM->>P: send(record noti_1)
    P->>API: POST /emails, Idempotency-Key noti_1
    API-->>P: 503
    P-->>NM: Mailkube could not send the message
    NM->>NM: mark failure
    NM-->>App: rejects
    App->>NM: createNotifications, the same idempotency_key
    NM->>P: send(record noti_1)
    P->>API: POST /emails, Idempotency-Key noti_1
    API-->>P: 200, replayed if the first attempt landed
    P-->>NM: id
    NM->>NM: store external_id, mark success
```

A notification that ended `success` is never resent: a third call with the same key returns without
a request. A failure is retried only from a call that carries the key, so pass one on every send.
Nothing is retried for you.
