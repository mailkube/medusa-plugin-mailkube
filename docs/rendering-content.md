# Rendering content

Mailkube template ids are not supported in this provider, so your project renders the email and
passes the result as `content`. Medusa's own recipe for a password reset already works that way.

```mermaid
sequenceDiagram
    participant Event as Medusa event
    participant Sub as Your subscriber
    participant R as Your renderer
    participant NM as Notification Module
    participant P as Provider
    participant API as Mailkube API

    Event->>Sub: auth.password_reset
    Sub->>R: render the template with the token
    R-->>Sub: subject, html, text
    Sub->>NM: createNotifications with content
    NM->>P: send(record)
    P->>API: POST /emails with the rendered html and text
    API-->>P: 200, id
    P-->>NM: id
```

## A subscriber that renders

```ts
import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework";
import { Modules } from "@medusajs/framework/utils";

import { renderResetEmail } from "../emails/reset-password";

export default async function passwordResetHandler({
  event: { data },
  container,
}: SubscriberArgs<{ entity_id: string; token: string }>) {
  const notifications = container.resolve(Modules.NOTIFICATION);
  const { subject, html, text } = await renderResetEmail({ token: data.token });

  await notifications.createNotifications({
    to: data.entity_id,
    channel: "email",
    template: "reset-password",
    content: { subject, html, text },
    idempotency_key: `reset-${data.entity_id}-${data.token.slice(-8)}`,
  });
}

export const config: SubscriberConfig = { event: "auth.password_reset" };
```

`renderResetEmail` is yours: React Email, MJML, Handlebars or a template literal all work. The
provider sees `html` and `text` and nothing else about how they were made. Keep `template` as a
label for your own records, since Medusa stores it on the notification.

## Moving off SendGrid templates

Medusa's SendGrid provider takes a `template` id and `data` and lets SendGrid render. Here the same
call needs the rendered `content` beside the `template` label, so render with the engine you use for
previews and keep the `template` value as it is.
