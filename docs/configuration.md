# Configuration

The provider reads the `options` of its block under the Notification Module's `providers`.

```mermaid
flowchart TD
    A["Medusa loads the provider"] --> B{"channels a non-empty list?"}
    B -- no --> X["startup fails, naming channels"]
    B -- yes --> C{"every option known and well typed?"}
    C -- no --> X2["startup fails, naming the option"]
    C -- yes --> D{"api_key set?"}
    D -- yes --> K["that key is used"]
    D -- no --> E{"MAILKUBE_API_KEY set?"}
    E -- yes --> K
    E -- no --> X3["startup fails, naming api_key and MAILKUBE_API_KEY"]
```

## Options

| Option | Default | Meaning |
| --- | --- | --- |
| `channels` | required | The channels Medusa routes to this provider, usually `["email"]` |
| `api_key` | `MAILKUBE_API_KEY` | The API key |
| `base_url` | `https://api.mailkube.com/mta/v1/` | The API base URL |
| `timeout_ms` | 30000 | Per request, in milliseconds |
| `from` | none | The sender of every notification that sets no `from` |
| `reply_to` | none | The reply-to of every notification that sets none |
| `fetch` | the runtime's `fetch` | A replacement `fetch`, for a proxy or a test |

An option left out, or set to `undefined`, takes its default. Any other name is refused at startup,
and the SDK's spellings get a hint: `apiKey` points to `api_key`, and `baseUrl`, `timeoutMs` and
`replyTo` likewise. The provider adds its own name and version to the SDK's `User-Agent`.

An `api_key` option wins over the environment variable. A missing key stops Medusa with an error
that names both, so a misconfigured deploy fails at start and not on the first order email.

## One provider per channel

Medusa routes a notification to the provider whose `channels` include the notification's channel, so
give each channel to one provider. Mailkube sends email whatever the channel is called, so name the
channel your code uses. A project with a second Medusa application on another Mailkube key
gives each application its own block and key.

## Senders

`from` and `reply_to` are defaults. A notification's own `from`, trimmed, wins when it is not blank,
and `provider_data.reply_to` wins over the `reply_to` option. A notification with no sender and no
`from` option reaches the API without one, and the API answers `missing_required_field`.

Put `from` on a domain verified in Mailkube. Each key sends from one domain.
