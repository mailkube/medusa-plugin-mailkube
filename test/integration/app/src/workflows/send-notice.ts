import { sendNotificationsStep } from "@medusajs/medusa/core-flows";
import { createWorkflow, transform, WorkflowResponse } from "@medusajs/framework/workflows-sdk";

export interface SendNoticeInput {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

// A workflow whose only step is core-flows' sendNotificationsStep, the way a project sends an
// email from a workflow.
export const sendNoticeWorkflow = createWorkflow("send-notice", (input: SendNoticeInput) => {
  const notifications = transform({ input }, ({ input }) => [
    {
      to: input.to,
      channel: "email",
      template: "notice",
      content: { subject: input.subject, text: input.text, html: input.html },
    },
  ]);

  return new WorkflowResponse(sendNotificationsStep(notifications));
});
