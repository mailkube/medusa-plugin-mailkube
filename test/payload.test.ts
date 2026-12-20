import { describe, expect, it } from "vitest";

import { toSendParams, type SendableNotification } from "../src/payload.js";
import { medusaNotification, wireBody } from "./helpers.js";

const NO_DEFAULTS = {};
const BASE_BODY = {
  to: "customer@example.test",
  subject: "Your order is confirmed",
  html: "<p>Thanks</p>",
  text: "Thanks",
};

// Map a notification and send it through the real SDK over a stub fetch; resolves with the JSON
// body on the wire.
async function wire(
  overrides: Record<string, unknown> = {},
  options: { from?: string; reply_to?: string } = NO_DEFAULTS,
): Promise<Record<string, unknown>> {
  const notification = medusaNotification(overrides) as unknown as SendableNotification;
  return wireBody(toSendParams(notification, options));
}

describe("toSendParams: recipients and content", () => {
  it("maps to, subject, html and text", async () => {
    expect(await wire({}, { from: "Acme <hello@acme.test>" })).toEqual({
      from: "Acme <hello@acme.test>",
      to: "customer@example.test",
      subject: "Your order is confirmed",
      html: "<p>Thanks</p>",
      text: "Thanks",
    });
  });

  it("sends the recipient as given: the API parses the address", async () => {
    const body = await wire({ to: "Jane Doe <jane@example.test>" });

    expect(body.to).toBe("Jane Doe <jane@example.test>");
  });

  it("sends content with only html", async () => {
    const body = await wire({ content: { subject: "Hi", html: "<p>x</p>" } });

    expect(body).toMatchObject({ subject: "Hi", html: "<p>x</p>" });
    expect(body).not.toHaveProperty("text");
  });

  it("sends content with only text", async () => {
    const body = await wire({ content: { subject: "Hi", text: "x" } });

    expect(body).toMatchObject({ subject: "Hi", text: "x" });
    expect(body).not.toHaveProperty("html");
  });

  it.each([
    ["content", { content: null }],
    ["to", { to: "" }],
    ["to", { to: null }],
    ["subject", { content: { html: "<p>x</p>" } }],
  ])("leaves an unset %s off the wire, for the API to name", async (key, overrides) => {
    const body = await wire(overrides);

    expect(body).not.toHaveProperty(key);
  });

  it("never forwards template or data", async () => {
    const body = await wire({
      template: "order-placed",
      data: { order_id: "order_1", secret: "s" },
    });

    expect(body).toEqual(BASE_BODY);
    expect(JSON.stringify(body)).not.toContain("order_1");
  });

  it("ignores the module's bookkeeping keys", async () => {
    const body = await wire({
      channel: "email",
      provider_id: "mailkube",
      trigger_type: "order.placed",
      resource_id: "order_1",
      resource_type: "order",
      receiver_id: "cus_1",
      original_notification_id: "noti_0",
      idempotency_key: "order-1234-placed",
      external_id: "em_0",
      status: "pending",
    });

    expect(body).toEqual(BASE_BODY);
  });
});

describe("toSendParams: the sender and the reply-to", () => {
  const options = { from: "Acme <hello@acme.test>", reply_to: "support@acme.test" };

  it("uses the option's from when the notification has none", async () => {
    expect((await wire({ from: null }, options)).from).toBe("Acme <hello@acme.test>");
  });

  it("lets the notification's from override the option, trimmed", async () => {
    const body = await wire({ from: "  Shop <shop@acme.test>  " }, options);

    expect(body.from).toBe("Shop <shop@acme.test>");
  });

  it.each(["", "   ", "\n\t"])("falls back to the option when from is blank (%j)", async (from) => {
    expect((await wire({ from }, options)).from).toBe("Acme <hello@acme.test>");
  });

  it("leaves from off the wire when neither is set, for the API to name", async () => {
    const body = await wire({ from: null });

    expect(body).not.toHaveProperty("from");
  });

  it("sends the option's reply_to", async () => {
    expect((await wire({}, options)).reply_to).toBe("support@acme.test");
  });

  it("leaves reply_to off the wire when no default is set", async () => {
    expect(await wire({}, { from: "a@acme.test" })).not.toHaveProperty("reply_to");
  });

  it.each([undefined, null, ""])("treats an option from of %j as unset", async (from) => {
    const body = await wire({ from: null }, { from: from as string });

    expect(body).not.toHaveProperty("from");
  });
});
