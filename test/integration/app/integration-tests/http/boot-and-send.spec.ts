import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { createMock } from "../mock-mailkube";
import {
  contentNotification,
  CUSTOMER,
  notificationModule,
  recordsFor,
  registeredProviders,
  rejection,
} from "../support";

jest.setTimeout(120 * 1000);

const mock = createMock();

medusaIntegrationTestRunner({
  testSuite: ({ dbConnection, getContainer }) => {
    beforeAll(() => mock.start());
    afterAll(() => mock.stop());
    beforeEach(() => mock.reset());

    describe("the provider inside Medusa: sending content", () => {
      it("case 1: registration", async () => {
        const providers = await registeredProviders(dbConnection);

        expect(providers).toHaveLength(1);
        expect(providers[0]).toMatchObject({ is_enabled: true, channels: ["email"] });
        expect(providers[0].id).toMatch(/mailkube/);
        expect(mock.requests).toHaveLength(0);
      });

      it("case 2: content send", async () => {
        const created = await notificationModule(getContainer()).createNotifications(
          contentNotification({ idempotency_key: "order-1-placed" }),
        );

        expect(mock.requests).toHaveLength(1);
        const [request] = mock.requests;
        expect(request).toMatchObject({ method: "POST", path: "/mta/v1/emails" });
        expect(request.headers.authorization).toBe("Bearer mk_test_integration");
        expect(request.headers["content-type"]).toBe("application/json");
        expect(request.headers["user-agent"]).toMatch(
          /^mailkube-node\/\S+ medusa-plugin-mailkube\/\S+$/,
        );
        expect(request.body).toEqual({
          from: "Acme <hello@acme.test>",
          reply_to: "support@acme.test",
          to: CUSTOMER,
          subject: "Your order is confirmed",
          html: "<p>Thanks</p>",
          text: "Thanks",
        });
        expect(request.headers["idempotency-key"]).toBe(created.id);

        const [record] = await recordsFor(getContainer());
        expect(record).toMatchObject({
          id: created.id,
          status: "success",
          external_id: "em_mock_1",
        });
        expect(record.provider_id).toMatch(/mailkube/);
      });

      it("case 3: sender and reply-to", async () => {
        const notifications = notificationModule(getContainer());

        await notifications.createNotifications(
          contentNotification({ from: "  Support <help@acme.test>  ", to: "a@example.test" }),
        );
        await notifications.createNotifications(
          contentNotification({ from: "   ", to: "b@example.test" }),
        );
        await notifications.createNotifications(
          contentNotification({
            to: "c@example.test",
            provider_data: { reply_to: "billing@acme.test" },
          }),
        );

        expect(mock.requests.map((request) => request.body?.from)).toEqual([
          "Support <help@acme.test>",
          "Acme <hello@acme.test>",
          "Acme <hello@acme.test>",
        ]);
        expect(mock.requests.map((request) => request.body?.reply_to)).toEqual([
          "support@acme.test",
          "support@acme.test",
          "billing@acme.test",
        ]);
      });

      it("case 4: provider data", async () => {
        await notificationModule(getContainer()).createNotifications(
          contentNotification({
            provider_data: {
              cc: ["a@example.test", "b@example.test"],
              bcc: "c@example.test",
              headers: { "X-Order": "order_1" },
              tags: [{ name: "kind", value: "order" }],
              topic: "orders",
              scheduled_at: "2026-12-24T09:00:00Z",
              batch_id: "batch_1",
            },
          }),
        );

        expect(mock.requests).toHaveLength(1);
        expect(mock.requests[0].body).toMatchObject({
          cc: ["a@example.test", "b@example.test"],
          bcc: "c@example.test",
          headers: { "X-Order": "order_1" },
          tags: [{ name: "kind", value: "order" }],
          topic: "orders",
          scheduled_at: "2026-12-24T09:00:00Z",
          batch_id: "batch_1",
        });
        expect((await recordsFor(getContainer()))[0].status).toBe("success");
      });

      it("case 5: attachments", async () => {
        await notificationModule(getContainer()).createNotifications(
          contentNotification({
            attachments: [
              { filename: "invoice.pdf", content: "JVBERi0xLjQK", content_type: "application/pdf" },
              { filename: "notes.txt", content: "bm90ZXMK", content_type: "text/plain" },
            ],
          }),
        );

        expect(mock.requests[0].body?.attachments).toEqual([
          { filename: "invoice.pdf", content: "JVBERi0xLjQK", content_type: "application/pdf" },
          { filename: "notes.txt", content: "bm90ZXMK", content_type: "text/plain" },
        ]);
      });
    });

    describe("the provider inside Medusa: refusing what Mailkube cannot send", () => {
      it("case 6: template without content", async () => {
        const error = await rejection(
          notificationModule(getContainer()).createNotifications({
            to: CUSTOMER,
            channel: "email",
            template: "order-placed",
            data: { order_id: "order_1" },
          }),
        );

        expect(error?.message).toContain("order-placed");
        expect(error?.message).toContain("Mailkube sends the rendered content");
        expect(mock.requests).toHaveLength(0);
        expect((await recordsFor(getContainer()))[0].status).toBe("failure");
      });

      it("case 7: unknown provider data", async () => {
        const error = await rejection(
          notificationModule(getContainer()).createNotifications(
            contentNotification({ provider_data: { personalizations: [{ to: [] }] } }),
          ),
        );

        expect(error?.message).toContain("provider_data.personalizations");
        expect(mock.requests).toHaveLength(0);
        expect((await recordsFor(getContainer()))[0].status).toBe("failure");
      });

      it("case 8: inline attachment", async () => {
        const error = await rejection(
          notificationModule(getContainer()).createNotifications(
            contentNotification({
              attachments: [
                {
                  filename: "logo.png",
                  content: "iVBORw0KGgo=",
                  disposition: "inline",
                  id: "logo",
                },
              ],
            }),
          ),
        );

        expect(error?.message).toContain("attachments[0].disposition");
        expect(mock.requests).toHaveLength(0);
        expect((await recordsFor(getContainer()))[0].status).toBe("failure");
      });
    });
  },
});
