import Resolver from '@forge/resolver';
import { createAdminHandlers } from '../composition/admin';
import { createLogger } from '../platform/logger';

// The admin page in Jira settings (F1.1 P1), which Manage apps opens as Get
// started and Configure: Setup and Roles, for Jira admins. The global page's
// Setup subpage registers the same handlers (composition/admin.ts).
const handlers = createAdminHandlers(createLogger());

const resolver = new Resolver();
for (const [key, handler] of Object.entries(handlers)) resolver.define(key, handler);

export const handler = resolver.getDefinitions();
