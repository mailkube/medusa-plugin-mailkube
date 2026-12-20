import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { createMock } from "../mock-mailkube";
import {
  contentNotification,
  CUSTOMER,
  notificationModule,
  recordsFor,
  rejection,
} from "../support";

jest.setTimeout(120 * 1000);

const mock = createMock();

// What a project meets when the Mailkube API says no, and what Medusa does with the retry.
// Medusa reduces whatever a provider throws to its message, so every assertion here reads the
// message the application sees.
medusaIntegrationTestRunner({
  testSuite: ({ getContainer }) => {
    beforeAll(() => mock.start());
    afterAll(() => mock.stop());
    beforeEach(() => mock.reset());

    describe("the provider inside Medusa: API failures", () => {
      it("case 9: permanent refusal", async () => {
        mock.respondWith({
          status: 422,
          headers: { "x-request-id": "req_422" },
          body: { name: "from_domain_not_allowed", message: "The sender domain is not verified" },
        });

        const error = await rejection(
          notificationModule(getContainer()).createNotifications(contentNotification()),
        );

        expect(mock.requests).toHaveLength(1);
        expect(error?.message).toContain("Mailkube refused the message");
        expect(error?.message).toContain("from_domain_not_allowed");
        expect(error?.message).toContain("req_422");
        expect((await recordsFor(getContainer()))[0].status).toBe("failure");
      });

      it("case 10: refused key", async () => {
        mock.respondWith({
          status: 403,
          body: { name: "invalid_api_key", message: "The API key is not valid" },
        });

        const error = await rejection(
          notificationModule(getContainer()).createNotifications(contentNotification()),
        );

        expect(mock.requests).toHaveLength(1);
        expect(error?.message).toContain("Mailkube refused the message");
        expect(error?.message).toContain("invalid_api_key");
      });

      it("case 11: rate limit", async () => {
        mock.respondWith({
          status: 429,
          headers: { "retry-after": "30" },
          body: { name: "rate_limit_exceeded", message: "Too many requests" },
        });

        const error = await rejection(
          notificationModule(getContainer()).createNotifications(contentNotification()),
        );

        expect(mock.requests).toHaveLength(1);
        expect(error?.message).toContain(
          "could not send the message, retry with the same idempotency_key if you passed one, after 30s",
        );
        expect((await recordsFor(getContainer()))[0].status).toBe("failure");
      });

      it("case 12: transient error", async () => {
        mock.respondWith({
          status: 503,
          body: { name: "application_error", message: "Try again shortly" },
        });

        const error = await rejection(
          notificationModule(getContainer()).createNotifications(contentNotification()),
        );

        expect(mock.requests).toHaveLength(1);
        expect(error?.message).toContain("could not send the message");
        expect((await recordsFor(getContainer()))[0].status).toBe("failure");
      });
    });

    describe("the provider inside Medusa: retrying", () => {
      // The case that pins the peer floor: before @medusajs/notification 2.22.7 the retry reached
      // send() under a new id, so the Idempotency-Key changed and the API sent a second email.
      it("case 13: retry with the same key", async () => {
        const notifications = notificationModule(getContainer());
        const key = "order-13-placed";
        mock.respondWith(
          { status: 503, body: { name: "application_error", message: "Try again shortly" } },
          {
            headers: { "idempotent-replayed": "true" },
            body: { id: "em_after_retry", message_id: "<em_after_retry@mailkube.test>" },
          },
        );

        const first = await rejection(
          notifications.createNotifications(contentNotification({ idempotency_key: key })),
        );
        // Medusa resolves a retry of an existing record with no value: the record is the answer.
        await notifications.createNotifications(contentNotification({ idempotency_key: key }));

        expect(first?.message).toContain("could not send the message");
        expect(mock.requests).toHaveLength(2);
        const records = await notifications.listNotifications({ idempotency_key: key });
        expect(records).toHaveLength(1);
        expect(records[0]).toMatchObject({ status: "success", external_id: "em_after_retry" });
        expect(mock.requests.map((request) => request.headers["idempotency-key"])).toEqual([
          records[0].id,
          records[0].id,
        ]);
      });

      it("case 14: success is not resent", async () => {
        const notifications = notificationModule(getContainer());
        const key = "order-14-placed";

        await notifications.createNotifications(contentNotification({ idempotency_key: key }));
        await notifications.createNotifications(contentNotification({ idempotency_key: key }));
        await notifications.createNotifications(contentNotification({ idempotency_key: key }));

        expect(mock.requests).toHaveLength(1);
        expect(await notifications.listNotifications({ to: CUSTOMER })).toHaveLength(1);
      });
    });
  },
});
