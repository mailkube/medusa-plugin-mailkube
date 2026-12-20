import { Modules } from "@medusajs/framework/utils";
import { medusaIntegrationTestRunner, TestEventUtils } from "@medusajs/test-utils";
import { createMock } from "../mock-mailkube";
import { sendNoticeWorkflow } from "../../src/workflows/send-notice";
import { notificationModule, recordsFor, rejection } from "../support";

jest.setTimeout(120 * 1000);

const mock = createMock();

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    beforeAll(() => mock.start());
    afterAll(() => mock.stop());
    beforeEach(() => mock.reset());

    describe("the provider inside Medusa: real flows", () => {
      it("case 15: password reset, a real flow", async () => {
        const email = "reset-me@example.test";
        await api.post("/auth/customer/emailpass/register", { email, password: "supersecret" });
        const eventBus = getContainer().resolve(Modules.EVENT_BUS);
        const subscriberRan = TestEventUtils.waitSubscribersExecution(
          "auth.password_reset",
          eventBus,
        );
        const emitted: any[] = [];
        eventBus.subscribe("auth.password_reset", async (event: any) => {
          emitted.push(event.data);
        });

        await api.post("/auth/customer/emailpass/reset-password", { identifier: email });
        await subscriberRan;

        expect(mock.requests).toHaveLength(1);
        const [request] = mock.requests;
        expect(request.body?.to).toBe(email);
        expect(request.body?.subject).toBe("Reset your password");
        expect(emitted).toHaveLength(1);
        expect(request.body?.html).toContain(emitted[0].token);
        const [record] = await recordsFor(getContainer(), email);
        expect(record.status).toBe("success");
      });

      it("case 16: workflow step", async () => {
        const { result } = await sendNoticeWorkflow(getContainer()).run({
          input: { to: "notice@example.test", subject: "Heads up", text: "Maintenance tonight." },
        });

        expect(mock.requests).toHaveLength(1);
        expect(mock.requests[0].body).toMatchObject({
          to: "notice@example.test",
          subject: "Heads up",
          text: "Maintenance tonight.",
        });
        expect(result).toHaveLength(1);
        expect(result[0].external_id).toBe("em_mock_1");
      });

      it("case 17: workflow step, refused", async () => {
        mock.respondWith({
          status: 422,
          headers: { "x-request-id": "req_wf" },
          body: { name: "from_domain_not_allowed", message: "The sender domain is not verified" },
        });

        const error = await rejection(
          sendNoticeWorkflow(getContainer()).run({
            input: { to: "notice@example.test", subject: "Heads up", text: "Maintenance tonight." },
          }),
        );

        expect(error?.message).toContain("Mailkube refused the message");
        expect(error?.message).toContain("from_domain_not_allowed");
        expect(mock.requests).toHaveLength(1);
        expect((await recordsFor(getContainer(), "notice@example.test"))[0].status).toBe("failure");
        expect(notificationModule(getContainer())).toBeDefined();
      });
    });
  },
});
