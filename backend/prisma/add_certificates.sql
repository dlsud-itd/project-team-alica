DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'CertificateTemplateStatus') THEN
    CREATE TYPE "CertificateTemplateStatus" AS ENUM ('DRAFT', 'ACTIVE');
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS "certificate_templates" (
  "id" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "status" "CertificateTemplateStatus" NOT NULL DEFAULT 'DRAFT',
  "backgroundFileName" TEXT,
  "backgroundMimeType" TEXT,
  "backgroundBytes" BYTEA,
  "backgroundPreviewUrl" TEXT,
  "backgroundWidth" DOUBLE PRECISION,
  "backgroundHeight" DOUBLE PRECISION,
  "signatureFileName" TEXT,
  "signatureMimeType" TEXT,
  "signatureBytes" BYTEA,
  "signatureWidth" DOUBLE PRECISION,
  "signatureHeight" DOUBLE PRECISION,
  "signatoryName" TEXT,
  "signatoryPosition" TEXT,
  "config" JSONB NOT NULL DEFAULT '{}',
  "activatedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "certificate_templates_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "certificate_templates_eventId_key" UNIQUE ("eventId"),
  CONSTRAINT "certificate_templates_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "issued_certificates" (
  "id" TEXT NOT NULL,
  "certificateCode" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "ticketId" TEXT NOT NULL,
  "userId" TEXT,
  "templateId" TEXT,
  "attendeeName" TEXT NOT NULL,
  "attendeeEmail" TEXT NOT NULL,
  "eventName" TEXT NOT NULL,
  "eventDateText" TEXT NOT NULL,
  "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "signatoryName" TEXT,
  "signatoryPosition" TEXT,
  "templateSnapshot" JSONB,
  "pdfBytes" BYTEA NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "issued_certificates_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "issued_certificates_certificateCode_key" UNIQUE ("certificateCode"),
  CONSTRAINT "issued_certificates_ticketId_key" UNIQUE ("ticketId"),
  CONSTRAINT "issued_certificates_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "issued_certificates_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "issued_certificates_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "issued_certificates_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "certificate_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "issued_certificates_eventId_userId_idx" ON "issued_certificates"("eventId", "userId");
CREATE INDEX IF NOT EXISTS "issued_certificates_certificateCode_idx" ON "issued_certificates"("certificateCode");
