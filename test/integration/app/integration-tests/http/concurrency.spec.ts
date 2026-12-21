import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { createMock } from "../mock-mailkube";
import { contentNotification, notificationModule } from "../support";

jest.setTimeout(120 * 1000);

const SENDS = 20;
const mock = createMock();

// Twenty sends in flight at once through the one service instance, answered out of order: each
// notification must end with the id the API issued for its own recipient.
medusaIntegrationTestRunner({
  testSuite: ({ getContainer }) => {
    beforeAll(() => mock.start());
    afterAll(() => mock.stop());
    beforeEach(() => mock.reset());

    describe("the provider inside Medusa: concurrency", () => {
      it("case 18: concurrent sends stay apart", async () => {
        mock.respondAlwaysWith((request) => {
          const index = Number(String(request.body?.to).replace(/\D/g, ""));
          return {
            delayMs: ((SENDS - index) * 7) % 41,
            body: { id: `em_for_${request.body?.to}`, message_id: `<${index}@mailkube.test>` },
          };
        });
        const notifications = notificationModule(getContainer());
        const recipients = Array.from({ length: SENDS }, (_, i) => `customer${i}@example.test`);

        await Promise.all(
          recipients.map((to) => notifications.createNotifications(contentNotification({ to }))),
        );

        expect(mock.requests).toHaveLength(SENDS);
        for (const to of recipients) {
          const [record] = await notifications.listNotifications({ to });
          expect(record).toMatchObject({ status: "success", external_id: `em_for_${to}` });
        }
      });
    });
  },
});
