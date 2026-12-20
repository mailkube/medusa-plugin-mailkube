import { describe, expect, it } from "vitest";

import { toAttachment } from "../src/attachments.js";
import { toSendParams, type SendableNotification } from "../src/payload.js";
import { medusaNotification, wireBody } from "./helpers.js";

const PDF = "JVBERi0xLjQK";

describe("toAttachment", () => {
  it("passes a base64 string through unchanged", () => {
    expect(toAttachment({ filename: "invoice.pdf", content: PDF })).toEqual({
      filename: "invoice.pdf",
      content: PDF,
    });
  });

  it("maps content_type to contentType", () => {
    expect(
      toAttachment({ filename: "invoice.pdf", content: PDF, content_type: "application/pdf" }),
    ).toEqual({ filename: "invoice.pdf", content: PDF, contentType: "application/pdf" });
  });

  it.each([undefined, null, ""])("leaves contentType out when content_type is %j", (type) => {
    const attachment = toAttachment({
      filename: "a.txt",
      content: "YQ==",
      content_type: type,
    });

    expect(attachment).not.toHaveProperty("contentType");
  });

  it("maps the disposition and id away: only filename, content and content type travel", () => {
    const attachment = toAttachment({
      filename: "a.txt",
      content: "YQ==",
      content_type: "text/plain",
      disposition: "attachment",
    });

    expect(Object.keys(attachment)).toEqual(["filename", "content", "contentType"]);
  });
});

describe("toSendParams: attachments", () => {
  const wire = async (attachments: unknown): Promise<Record<string, unknown>> => {
    const notification = medusaNotification({ attachments }) as unknown as SendableNotification;
    return wireBody(toSendParams(notification, {}));
  };

  it("sends every attachment with its base64 content, name and type", async () => {
    const body = await wire([
      { filename: "invoice.pdf", content: PDF, content_type: "application/pdf" },
      { filename: "notes.txt", content: "bm90ZXM=" },
    ]);

    expect(body.attachments).toEqual([
      { filename: "invoice.pdf", content: PDF, content_type: "application/pdf" },
      { filename: "notes.txt", content: "bm90ZXM=" },
    ]);
  });

  it.each([null, undefined, []])("leaves attachments off the wire for %j", async (attachments) => {
    expect(await wire(attachments)).not.toHaveProperty("attachments");
  });
});
