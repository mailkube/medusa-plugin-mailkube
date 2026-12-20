import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { createMock } from "../mock-mailkube";
import {
  contentNotification,
  notificationModule,
  recordsFor,
  registeredProviders,
} from "../support";

jest.setTimeout(120 * 1000);

// The config adds `plugins: ["medusa-plugin-mailkube"]` beside the provider block when this is set
// (Jest gives each spec file its own process.env).
process.env.MAILKUBE_PLUGIN_ENTRY = "1";

const mock = createMock();

medusaIntegrationTestRunner({
  testSuite: ({ dbConnection, getContainer }) => {
    beforeAll(() => mock.start());
    afterAll(() => mock.stop());
    beforeEach(() => mock.reset());

    describe("the provider inside Medusa: listed as a plugin", () => {
      it("case 22: plugin entry", async () => {
        const config = getContainer().resolve("configModule");
        expect(config.plugins.map((plugin: any) => plugin.resolve)).toContain(
          "medusa-plugin-mailkube",
        );
        expect(await registeredProviders(dbConnection)).toHaveLength(1);
        expect(mock.requests).toHaveLength(0);

        await notificationModule(getContainer()).createNotifications(contentNotification());

        expect(mock.requests).toHaveLength(1);
        expect((await recordsFor(getContainer()))[0].status).toBe("success");
      });
    });
  },
});
