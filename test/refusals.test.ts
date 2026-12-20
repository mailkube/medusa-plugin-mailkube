import { MedusaError } from "@medusajs/framework/utils";
import { describe, expect, it } from "vitest";

import { MailkubeNotificationError } from "../src/errors.js";
import { assertSendable } from "../src/refusals.js";
import { medusaNotification } from "./helpers.js";
import { REFUSAL_CASES, VALID } from "./refusal-cases.js";

describe("assertSendable: refusals", () => {
  it.each(REFUSAL_CASES)("refuses $name, naming $key", ({ notification, key, hint }) => {
    let caught: unknown;
    try {
      assertSendable(notification);
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(MailkubeNotificationError);
    const refusal = caught as MailkubeNotificationError;
    expect(MedusaError.isMedusaError(refusal)).toBe(true);
    expect(refusal.permanent).toBe(true);
    expect(refusal.type).toBe(MedusaError.Types.INVALID_DATA);
    expect(refusal.message).toContain(key);
    if (hint) {
      expect(refusal.message).toMatch(hint);
    }
  });

  it("never lets the prototype supply a key: JSON __proto__ is refused, nothing is polluted", () => {
    const polluted = JSON.parse(
      '{"to": "b@example.test", "content": {"text": "x"}, "provider_data": {"__proto__": {"polluted": true}}}',
    ) as object;

    expect(() => {
      assertSendable(polluted);
    }).toThrow(/provider_data\.__proto__/);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("names the template in the refusal of a send with no content", () => {
    expect(() => {
      assertSendable({ ...VALID, content: undefined, template: "order-placed" });
    }).toThrow(
      /Mailkube sends the rendered content: pass "content" with "html" or "text"\. The notification's template \("order-placed"\) is a label Medusa keeps; Mailkube template ids are not supported\./,
    );
  });
});

describe("assertSendable: what it accepts", () => {
  const accepts = (notification: unknown): void => {
    expect(() => {
      assertSendable(notification);
    }).not.toThrow();
  };

  it("accepts a notification as Medusa builds it", () => {
    accepts(VALID);
  });

  it("accepts content with html only or text only", () => {
    accepts({ ...VALID, content: { html: "<p>x</p>" } });
    accepts({ ...VALID, content: { text: "x" } });
  });

  it("accepts an unset to or from, since the API names a missing sender or recipient", () => {
    accepts({ ...VALID, to: "", from: null });
    accepts({ ...VALID, to: null, from: undefined });
  });

  it("accepts the module's own bookkeeping keys, and keys it does not know", () => {
    accepts({ ...VALID, status: "pending", resource_type: "order", something_new: { a: 1 } });
  });

  it("accepts a template of any kind beside content: it is a label Medusa keeps", () => {
    accepts({ ...VALID, template: undefined });
    accepts({ ...VALID, template: 5 });
  });

  it("accepts attachments in every documented form", () => {
    accepts({
      ...VALID,
      attachments: [
        { filename: "a.pdf", content: "JVBERi0xLjQK", content_type: "application/pdf" },
        { filename: "b.txt", content: "YQ==", content_type: null, disposition: "attachment" },
        { filename: "c.txt", content: "YQ==", disposition: null, id: null },
      ],
    });
    accepts({ ...VALID, attachments: null });
    accepts({ ...VALID, attachments: [] });
  });

  it("accepts provider_data with every key in every documented form", () => {
    accepts(
      medusaNotification({
        provider_data: {
          cc: ["a@example.test", "b@example.test"],
          bcc: "c@example.test",
          reply_to: ["r@example.test"],
          headers: { "X-Order": "order_1" },
          tags: [{ name: "kind", value: "order" }],
          topic: "orders",
          scheduled_at: new Date(),
          batch_id: "batch_1",
        },
      }),
    );
    accepts(medusaNotification({ provider_data: { scheduled_at: "2026-12-24T09:00:00Z" } }));
  });

  it("accepts null and empty provider_data values as unset", () => {
    accepts(
      medusaNotification({
        provider_data: { cc: null, bcc: "", reply_to: null, topic: "", batch_id: null },
      }),
    );
    accepts(medusaNotification({ provider_data: null }));
    accepts(medusaNotification({ provider_data: {} }));
  });
});
