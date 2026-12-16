export const CUSTOMER_REQUESTED_SERVICES = [
  'CCTV installation',
  'Intruder alarm installation',
  'Electric fencing',
  'Razor wire installation',
  'Automatic gate installation',
  'Biometric access control',
  'Video intercom installation',
  'Solar and backup power systems',
  'Structured network cabling',
  'Google Business Profile setup',
  'Website design and development'
] as const;

export type CustomerRequestedService = typeof CUSTOMER_REQUESTED_SERVICES[number];

export interface PreliminaryAssessment {
  requestedService: CustomerRequestedService;
  customerRequest: string;
  status: 'survey_required';
  estimatedProjectRangeKES: null;
  estimatedCosts: null;
  hardwareBillOfMaterials: [];
  recommendations: [];
  message: string;
}

/**
 * Public-facing recommendation policy: only acknowledge the single service
 * explicitly selected by the customer. Do not generate BOMs, quantities,
 * prices, brands, or cross-category suggestions from incomplete inputs.
 */
export const buildPreliminaryAssessment = (
  requestedService: unknown,
  customerRequest: unknown
): PreliminaryAssessment | null => {
  if (typeof requestedService !== 'string'
    || !CUSTOMER_REQUESTED_SERVICES.includes(requestedService as CustomerRequestedService)
    || typeof customerRequest !== 'string'
    || customerRequest.trim().length < 8
    || customerRequest.trim().length > 1200) {
    return null;
  }

  return {
    requestedService: requestedService as CustomerRequestedService,
    customerRequest: customerRequest.trim(),
    status: 'survey_required',
    estimatedProjectRangeKES: null,
    estimatedCosts: null,
    hardwareBillOfMaterials: [],
    recommendations: [],
    message: 'No equipment list or price has been generated because the required measurements and quantities have not yet been confirmed. HYNOVA will size only the service you requested after clarification or a site survey.'
  };
};
