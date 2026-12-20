/**
 * medusa-plugin-mailkube
 *
 * The public surface. Named exports, except the entry's default: Medusa's loader reads
 * `default ?? module` and needs `services` (`@medusajs/modules-sdk`, `loadModuleProvider`), so
 * `ModuleProvider` is the one default export of the package.
 *
 * A project registers it as `resolve: "medusa-plugin-mailkube/providers/mailkube"` in the
 * Notification Module's `providers` option; `package.json` maps `./providers/*` to this file.
 */
import { MailkubeNotificationProviderService } from "../../service.js";
import { Modules, ModuleProvider } from "@medusajs/framework/utils";

export default ModuleProvider(Modules.NOTIFICATION, {
  services: [MailkubeNotificationProviderService],
});

export { MailkubeNotificationProviderService } from "../../service.js";
export { MailkubeNotificationError } from "../../errors.js";
export type { MailkubeProviderOptions } from "../../config.js";
export type { MailkubeProviderData } from "../../payload.js";
export { version } from "../../version.js";
