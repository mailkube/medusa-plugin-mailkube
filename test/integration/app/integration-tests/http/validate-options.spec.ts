import { moduleProviderLoader } from "@medusajs/framework/modules-sdk";
import { createMedusaContainer } from "@medusajs/framework/utils";
import { createMock } from "../mock-mailkube";

const PROVIDER = "medusa-plugin-mailkube/providers/mailkube";

const mock = createMock();

// Medusa's own loader, given the package path and a provider block: what runs at startup, with no
// database and no application.
async function load(options: Record<string, unknown>): Promise<Error | undefined> {
  try {
    await moduleProviderLoader({
      container: createMedusaContainer(),
      providers: [{ resolve: PROVIDER, id: "mailkube", options }],
    } as any);
  } catch (error) {
    return error as Error;
  }
  return undefined;
}

describe("the provider inside Medusa: validating options", () => {
  beforeAll(() => mock.start());
  afterAll(() => mock.stop());

  it("case 19: missing key", async () => {
    const saved = process.env.MAILKUBE_API_KEY;
    delete process.env.MAILKUBE_API_KEY;
    try {
      const error: any = await load({ channels: ["email"] });

      expect(error).toBeInstanceOf(Error);
      expect(error.type).toBe("invalid_data");
      expect(error.message).toContain("api_key");
      expect(error.message).toContain("MAILKUBE_API_KEY");
      expect(mock.requests).toHaveLength(0);
    } finally {
      if (saved !== undefined) process.env.MAILKUBE_API_KEY = saved;
    }
  });

  it("case 20: empty channels", async () => {
    const empty: any = await load({ channels: [], api_key: "mk_test_x" });
    const absent: any = await load({ api_key: "mk_test_x" });

    for (const error of [empty, absent]) {
      expect(error).toBeInstanceOf(Error);
      expect(error.type).toBe("invalid_data");
      expect(error.message).toContain("channels");
    }
  });

  it("case 21: unknown option", async () => {
    const error: any = await load({
      channels: ["email"],
      api_key: "mk_test_x",
      apiKey: "mk_test_y",
    });

    expect(error).toBeInstanceOf(Error);
    expect(error.type).toBe("invalid_data");
    expect(error.message).toContain("apiKey");
    expect(error.message).toContain("api_key");
  });
});
