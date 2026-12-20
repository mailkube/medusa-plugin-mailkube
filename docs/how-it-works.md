# How it works

One notification makes one HTTPS request. Medusa loads the provider when the application starts and
builds the service at the first send.

```mermaid
sequenceDiagram
    participant Caller as Subscriber or workflow
    participant NM as Notification Module
    participant P as Provider
    participant SDK as mailkube-node
    participant API as Mailkube API

    Caller->>NM: createNotifications(notification)
    NM->>NM: store the record as pending
    NM->>P: send(record)
    P->>P: check every field, refuse what Mailkube cannot send
    P->>P: map to SendEmailParams
    P->>SDK: emails.send(params)
    SDK->>API: POST /emails with Idempotency-Key
    API-->>SDK: 200 with id and message_id
    SDK-->>P: Email
    P-->>NM: id
    NM->>NM: store external_id, mark success
    NM-->>Caller: the notification
```

The check runs before any request. A malformed value, an unknown `provider_data` key or an inline
attachment is refused with the key named, and nothing is sent. The record is then marked `failure`.

The provider holds no state between sends. The service builds one SDK client from the options, and
each `send` reads only its own record, so concurrent sends never see each other's fields.

## How Medusa finds it

`resolve: "medusa-plugin-mailkube/providers/mailkube"` is a path into the package. Medusa resolves
it from your project directory through the package's `exports` map, loads the file and reads its
default export, a `ModuleProvider` that lists one service. It then calls the service's static
`validateOptions` with your options, before the application accepts any request, so a bad option
stops startup. The service itself is built by Medusa's container at the first send, which is why no
option check lives in the constructor. The package needs no entry under `plugins`.

## Module map

| File | Job |
| --- | --- |
| `src/providers/mailkube/index.ts` | the `ModuleProvider` default export and the named exports |
| `src/service.ts` | the adapter: `validateOptions`, the constructor, `send` |
| `src/config.ts` | provider options to the SDK client, with the `User-Agent` suffix |
| `src/refusals.ts` | the shape check, and the fields Mailkube cannot honour |
| `src/payload.ts` | the checked notification and the options to `SendEmailParams` |
| `src/attachments.ts` | one attachment to the SDK's `Attachment` |
| `src/errors.ts` | `MailkubeNotificationError`, and SDK errors to Medusa's error type |
| `src/unset.ts` | what counts as a field left unset |
