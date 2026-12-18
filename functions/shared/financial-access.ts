export interface PlatformOrgAuth {
  tenantId: string | null;
  role: string | null;
  platformAdmin: boolean;
}

export const INTERNAL_FINANCIAL_ROLES = new Set(['OWNER', 'ADMIN', 'EXECUTIVE', 'FINANCE']);

export function hasPlatformOrganizationRole(
  auth: PlatformOrgAuth,
  platformOrganizationId: string | undefined,
  allowedRoles: readonly string[]
): boolean {
  return auth.platformAdmin || Boolean(
    platformOrganizationId
      && auth.tenantId === platformOrganizationId
      && auth.role
      && allowedRoles.includes(auth.role)
  );
}

/** Remove compensation, platform revenue and payout state from non-finance API summaries. */
export function redactWorkflowFinancials<T extends Record<string, unknown>>(
  workflow: T,
  role: string | null,
  platformAdmin: boolean
): T {
  if (platformAdmin || INTERNAL_FINANCIAL_ROLES.has(role || '')) return workflow;
  const safe: Record<string, unknown> = { ...workflow };
  delete safe.technician_payout_kes;
  delete safe.platform_fee_kes;
  delete safe.payout_status;
  return safe as T;
}
