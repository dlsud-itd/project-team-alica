export type CertificateFieldKey =
  | 'attendeeName'
  | 'eventName'
  | 'eventDate'
  | 'dateIssued'
  | 'certificateId'
  | 'signatoryName'
  | 'signatoryPosition';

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

export interface CertificateSignaturePlacement {
  enabled: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CertificateQrPlacement {
  enabled: boolean;
  x: number;
  y: number;
  size: number;
}

export interface CertificateTemplateConfig {
  fields: CertificateFieldConfig[];
  signature: CertificateSignaturePlacement;
  qrCode: CertificateQrPlacement;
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
  hasSignature: boolean;
  signatureFileName: string | null;
  signatureMimeType: string | null;
  signatureDataUrl: string | null;
  signatureWidth: number | null;
  signatureHeight: number | null;
  signatoryName: string;
  signatoryPosition: string;
  config: CertificateTemplateConfig;
  activatedAt: string | null;
  updatedAt: string | null;
}

export interface UpdateCertificateTemplatePayload {
  signatoryName?: string;
  signatoryPosition?: string;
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
  signatoryName: string | null;
  signatoryPosition: string | null;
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
  signatoryName: string | null;
  signatoryPosition: string | null;
}
