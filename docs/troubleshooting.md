# Troubleshooting

## Startup fails

The message names the option. `channels` missing or empty, an unknown option, an option of the
wrong type and a missing key all stop Medusa before it serves a request.

```mermaid
sequenceDiagram
    participant Medusa as Medusa startup
    participant L as Module loader
    participant P as Provider
    participant SDK as mailkube-node

    Medusa->>L: load the Notification Module providers
    L->>P: validateOptions(options)
    P->>P: check channels and every option
    P->>SDK: build the client
    alt options and key are fine
        SDK-->>P: client
        P-->>L: ok
        L-->>Medusa: provider registered
    else a bad option or no key
        P-->>L: INVALID_DATA, naming the option
        L-->>Medusa: startup fails
    end
```

A missing key names `api_key` and `MAILKUBE_API_KEY`. Set the variable, or the option, before Medusa
starts.

## `Unable to find module medusa-plugin-mailkube/providers/mailkube`

Medusa could not resolve the path from your project directory. Check that the package is installed
in the project that runs Medusa, and that `resolve` is spelled exactly
`medusa-plugin-mailkube/providers/mailkube`.

## `invalid_api_key`

The key is wrong, revoked, or belongs to an organization or domain that cannot send yet. An
`api_key` option wins over `MAILKUBE_API_KEY`, so check which one the process reads.

## `from_domain_not_allowed`

The sender is not on the domain the key was created for. Each key sends from one domain, so set the
`from` option on it.

## `missing_required_field`

`from`, `to` or `subject` is missing, and the API's message names which. A notification with no
`from` and no `from` option lands here.

## `body_content_rejected` or `link_reputation_blocked`

The body scan refused the message: it links to more than 20 domains, or to a blocklisted one. An
order email with many product links can trip it. Retrying the same message gives the same answer.

## `Mailkube sends the rendered content`

The notification has no `html` and no `text`. Render the content and pass it as `content`, see
[rendering content](rendering-content.md).

## A key is refused as `not supported`

The message names the key and what to use instead. [message-mapping.md](message-mapping.md#refused)
lists them all.

## The notification is `success` and nothing arrived

A scheduled message is `success` as soon as Mailkube accepts it. Check its `scheduled_at`, or list
it through the SDK's `scheduledEmails`.

## Two providers on one channel

Give each channel to one provider. Remove `email` from the `channels` of the provider you replace.
