export type ProjectWorkflowStatus =
  | 'QUOTE_DRAFT'
  | 'QUOTE_APPROVED'
  | 'CUSTOMER_ACCEPTED'
  | 'TECHNICIAN_ASSIGNED'
  | 'IN_PROGRESS'
  | 'AWAITING_CUSTOMER_CONFIRMATION'
  | 'COMPLETED';

const transitions: Record<ProjectWorkflowStatus, ProjectWorkflowStatus[]> = {
  QUOTE_DRAFT: ['QUOTE_APPROVED'],
  QUOTE_APPROVED: ['CUSTOMER_ACCEPTED'],
  CUSTOMER_ACCEPTED: ['TECHNICIAN_ASSIGNED'],
  TECHNICIAN_ASSIGNED: ['IN_PROGRESS'],
  IN_PROGRESS: ['AWAITING_CUSTOMER_CONFIRMATION'],
  AWAITING_CUSTOMER_CONFIRMATION: ['COMPLETED'],
  COMPLETED: []
};

export const isAllowedProjectWorkflowTransition = (
  current: string,
  next: ProjectWorkflowStatus
): boolean => Object.prototype.hasOwnProperty.call(transitions, current)
  && transitions[current as ProjectWorkflowStatus].includes(next);

export const getProjectWorkflowNextStatuses = (current: string): ProjectWorkflowStatus[] =>
  Object.prototype.hasOwnProperty.call(transitions, current)
    ? [...transitions[current as ProjectWorkflowStatus]]
    : [];
