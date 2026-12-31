import { createApiClient } from "@loophole/api-client";
import { createAdminAccounts } from "./accounts.ts";
import { createHealth } from "./health.ts";

export type { ResetLink, Signup } from "./accounts.ts";
export {
  type AdminHealth,
  elapsedText,
  failureText,
  queueText,
  stockText,
} from "./health.ts";

const client = createApiClient();

/** The admins' health report. */
export const health = createHealth(client);

/** Waiting sign-ups and password reset links. */
export const accounts = createAdminAccounts(client);
