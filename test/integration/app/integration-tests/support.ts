import { Modules } from "@medusajs/framework/utils";

/** The recipient every spec sends to unless a case needs another. */
export const CUSTOMER = "customer@example.test";

/** The Notification Module, resolved from the running application's container. */
export function notificationModule(container: any): any {
  return container.resolve(Modules.NOTIFICATION);
}

/** A notification with rendered content, the way a project's subscriber creates one. */
export function contentNotification(overrides: Record<string, unknown> = {}) {
  return {
    to: CUSTOMER,
    channel: "email",
    template: "order-placed",
    data: { order_id: "order_1" },
    content: { subject: "Your order is confirmed", html: "<p>Thanks</p>", text: "Thanks" },
    ...overrides,
  };
}

/** The persisted records for a recipient, as `listNotifications` returns them. */
export async function recordsFor(container: any, to: string = CUSTOMER) {
  return notificationModule(container).listNotifications({ to });
}

/** What a call rejected with, or undefined when it resolved. */
export async function rejection(call: Promise<unknown>): Promise<Error | undefined> {
  try {
    await call;
  } catch (error) {
    return error as Error;
  }
  return undefined;
}

/** The providers the Notification Module registered, read from its table. */
export async function registeredProviders(dbConnection: any): Promise<any[]> {
  const { rows } = await dbConnection.raw(
    "select id, is_enabled, channels from notification_provider order by id",
  );
  return rows;
}
