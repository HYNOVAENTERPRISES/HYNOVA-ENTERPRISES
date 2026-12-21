export interface NotificationTestRoutingConfig {
  testMode?: string;
  pagesBranch?: string;
  testSinkEmail?: string;
}

const isValidEmail = (value: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

export const resolveNotificationRecipient = (
  config: NotificationTestRoutingConfig,
  originalRecipient: string,
  syntheticLead: boolean
): string | null => {
  if (config.testMode !== 'true') {
    return isValidEmail(originalRecipient) ? originalRecipient : null;
  }

  const sink = config.testSinkEmail?.trim() || '';
  if (
    !config.pagesBranch
    || config.pagesBranch.toLowerCase() === 'main'
    || !syntheticLead
    || !isValidEmail(sink)
  ) {
    return null;
  }
  return sink;
};
