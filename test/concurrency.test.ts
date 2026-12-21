import { describe, expect, it } from "vitest";

import { MailkubeNotificationProviderService } from "../src/providers/mailkube/index.js";
import { API_KEY, medusaNotification } from "./helpers.js";

const SENDS = 32;

// A fetch that answers each send after a varying delay, with the subject it received as the id, so
// answers return out of order and a mix-up between sends shows in the result.
function echoFetch() {
  const bodies: Record<string, unknown>[] = [];
  const fetch: typeof globalThis.fetch = async (_input, init) => {
    const body = JSON.parse(init?.body as string) as Record<string, string>;
    bodies.push(body);
    const index = Number(body.subject?.replace("Order ", ""));
    await new Promise((resolve) => setTimeout(resolve, (SENDS - index) % 7));
    return new Response(JSON.stringify({ id: `em_${body.subject}`, message_id: "<m@x>" }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
  return { fetch, bodies };
}

describe("concurrent sends", () => {
  it("keep their own recipients, subjects and results across one service instance", async () => {
    const { fetch, bodies } = echoFetch();
    const service = new MailkubeNotificationProviderService(
      {},
      { channels: ["email"], api_key: API_KEY, fetch, from: "Acme <hello@acme.test>" },
    );

    const results = await Promise.all(
      Array.from({ length: SENDS }, (_, index) =>
        service.send(
          medusaNotification({
            id: `noti_${String(index)}`,
            to: `customer${String(index)}@example.test`,
            content: { subject: `Order ${String(index)}`, text: `Body ${String(index)}` },
          }),
        ),
      ),
    );

    expect(results.map((result) => result.id)).toEqual(
      Array.from({ length: SENDS }, (_, index) => `em_Order ${String(index)}`),
    );
    expect(bodies).toHaveLength(SENDS);
    for (const body of bodies) {
      const index = String(body.subject).replace("Order ", "");
      expect(body).toMatchObject({
        to: `customer${index}@example.test`,
        text: `Body ${index}`,
        from: "Acme <hello@acme.test>",
      });
    }
  });
});
