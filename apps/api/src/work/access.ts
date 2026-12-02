import type { PermissionKey } from '@esports/shared';
import type { TenantContext } from '../authz/context.js';
import { Errors } from '../common/errors.js';

export function requireAny(ctx: TenantContext, permissions: PermissionKey[]) {
  if (!permissions.some((permission) => ctx.access.has(permission))) throw Errors.forbidden();
}
