export type CertificateFieldKey = 'attendeeName' | 'certificateId';

export type CertificateFontFamily = 'sans' | 'serif' | 'mono';

export type CertificateTextAlign = 'left' | 'center' | 'right';

export interface CertificateFieldConfig {
  key: CertificateFieldKey;
  label: string;
  description: string;
  required: boolean;
  enabled: boolean;
  x: number;
  y: number;
  width: number;
  fontFamily: CertificateFontFamily;
  fontSize: number;
  color: string;
  bold: boolean;
  align: CertificateTextAlign;
}

export interface CertificateTemplateConfig {
  fields: CertificateFieldConfig[];
}

export type CertificateConfigurationStatus = 'NOT_CONFIGURED' | 'DRAFT' | 'ACTIVE';

export interface OrganizerCertificateTemplate {
  eventId: string;
  eventName: string;
  eventDateText: string;
  configurationStatus: CertificateConfigurationStatus;
  hasRequiredBooths: boolean;
  requiredBoothsCount: number;
  issuedCount: number;
  hasBackground: boolean;
  backgroundFileName: string | null;
  backgroundMimeType: string | null;
  backgroundDataUrl: string | null;
  backgroundPreviewUrl: string | null;
  backgroundWidth: number | null;
  backgroundHeight: number | null;
  config: CertificateTemplateConfig;
  activatedAt: string | null;
  updatedAt: string | null;
}

export interface UpdateCertificateTemplatePayload {
  backgroundPreviewUrl?: string | null;
  config?: CertificateTemplateConfig;
}

export interface IssuedCertificateSummary {
  id: string;
  certificateCode: string;
  eventId: string;
  eventName: string;
  eventDateText: string;
  attendeeName: string;
  issuedAt: string;
  verificationUrl: string;
}

export type AttendeeCertificateState =
  | 'NOT_REGISTERED'
  | 'IN_PROGRESS'
  | 'NO_REQUIRED_BOOTHS'
  | 'TEMPLATE_UNAVAILABLE'
  | 'READY'
  | 'GENERATION_FAILED';

export interface AttendeeCertificateStatus {
  state: AttendeeCertificateState;
  eventId: string;
  eventName: string;
  templateActive: boolean;
  certification: {
    requiredVisitedCount: number;
    requiredTotalCount: number;
    requiredPercent: number;
    hasRequiredBooths: boolean;
    eligible: boolean;
  } | null;
  certificate: IssuedCertificateSummary | null;
  message: string;
}

export interface CertificateVerificationResult {
  valid: boolean;
  certificateCode: string;
  attendeeName: string;
  eventName: string;
  eventDateText: string;
  issuedAt: string;
}
