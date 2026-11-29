import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  AttendeeCertificateStatus,
  CertificateVerificationResult,
  IssuedCertificateSummary,
  OrganizerCertificateTemplate,
  UpdateCertificateTemplatePayload,
} from './certificate.models';

interface ApiResponse<T> {
  success: boolean;
  data: T;
}

@Injectable({ providedIn: 'root' })
export class CertificateService {
  private readonly http = inject(HttpClient);

  private get api(): string {
    return environment.apiUrl;
  }

  // ---- Organizer Endpoints ----

  getTemplate(eventId: string): Observable<OrganizerCertificateTemplate> {
    return this.http
      .get<ApiResponse<OrganizerCertificateTemplate>>(
        `${this.api}/events/${encodeURIComponent(eventId)}/certificate-template`,
      )
      .pipe(map((res) => res.data));
  }

  getTemplateBackgroundBlob(eventId: string): Observable<Blob> {
    return this.http.get(
      `${this.api}/events/${encodeURIComponent(eventId)}/certificate-template/background`,
      { responseType: 'blob' },
    );
  }

  uploadBackground(
    eventId: string,
    file: File,
    meta?: { previewDataUrl?: string; width?: number; height?: number },
  ): Observable<OrganizerCertificateTemplate> {
    const formData = new FormData();
    formData.append('file', file, file.name);
    if (meta?.previewDataUrl) {
      formData.append('previewDataUrl', meta.previewDataUrl);
    }
    if (meta?.width) {
      formData.append('width', String(meta.width));
    }
    if (meta?.height) {
      formData.append('height', String(meta.height));
    }
    return this.http
      .post<ApiResponse<OrganizerCertificateTemplate>>(
        `${this.api}/events/${encodeURIComponent(eventId)}/certificate-template/background`,
        formData,
      )
      .pipe(map((res) => res.data));
  }

  removeBackground(eventId: string): Observable<OrganizerCertificateTemplate> {
    return this.http
      .delete<ApiResponse<OrganizerCertificateTemplate>>(
        `${this.api}/events/${encodeURIComponent(eventId)}/certificate-template/background`,
      )
      .pipe(map((res) => res.data));
  }

  uploadSignature(
    eventId: string,
    file: File,
    meta?: { width?: number; height?: number },
  ): Observable<OrganizerCertificateTemplate> {
    const formData = new FormData();
    formData.append('file', file, file.name);
    if (meta?.width) {
      formData.append('width', String(meta.width));
    }
    if (meta?.height) {
      formData.append('height', String(meta.height));
    }
    return this.http
      .post<ApiResponse<OrganizerCertificateTemplate>>(
        `${this.api}/events/${encodeURIComponent(eventId)}/certificate-template/signature`,
        formData,
      )
      .pipe(map((res) => res.data));
  }

  removeSignature(eventId: string): Observable<OrganizerCertificateTemplate> {
    return this.http
      .delete<ApiResponse<OrganizerCertificateTemplate>>(
        `${this.api}/events/${encodeURIComponent(eventId)}/certificate-template/signature`,
      )
      .pipe(map((res) => res.data));
  }

  saveTemplate(
    eventId: string,
    payload: UpdateCertificateTemplatePayload,
  ): Observable<OrganizerCertificateTemplate> {
    return this.http
      .put<ApiResponse<OrganizerCertificateTemplate>>(
        `${this.api}/events/${encodeURIComponent(eventId)}/certificate-template`,
        payload,
      )
      .pipe(map((res) => res.data));
  }

  activateTemplate(
    eventId: string,
    payload?: UpdateCertificateTemplatePayload,
  ): Observable<OrganizerCertificateTemplate> {
    return this.http
      .post<ApiResponse<OrganizerCertificateTemplate>>(
        `${this.api}/events/${encodeURIComponent(eventId)}/certificate-template/activate`,
        payload ?? {},
      )
      .pipe(map((res) => res.data));
  }

  deactivateTemplate(eventId: string): Observable<OrganizerCertificateTemplate> {
    return this.http
      .post<ApiResponse<OrganizerCertificateTemplate>>(
        `${this.api}/events/${encodeURIComponent(eventId)}/certificate-template/deactivate`,
        {},
      )
      .pipe(map((res) => res.data));
  }

  downloadSamplePreviewPdf(eventId: string): Observable<Blob> {
    return this.http.get(
      `${this.api}/events/${encodeURIComponent(eventId)}/certificate-template/preview-pdf`,
      { responseType: 'blob' },
    );
  }

  // ---- Attendee & Public Verification Endpoints ----

  getMyCertificateForEvent(eventIdOrSlug: string): Observable<AttendeeCertificateStatus> {
    return this.http
      .get<ApiResponse<AttendeeCertificateStatus>>(
        `${this.api}/events/${encodeURIComponent(eventIdOrSlug)}/my-certificate`,
      )
      .pipe(map((res) => res.data));
  }

  retryMyCertificateForEvent(eventIdOrSlug: string): Observable<AttendeeCertificateStatus> {
    return this.http
      .post<ApiResponse<AttendeeCertificateStatus>>(
        `${this.api}/events/${encodeURIComponent(eventIdOrSlug)}/my-certificate/retry`,
        {},
      )
      .pipe(map((res) => res.data));
  }

  getMyCertificates(): Observable<IssuedCertificateSummary[]> {
    return this.http
      .get<ApiResponse<IssuedCertificateSummary[]>>(`${this.api}/certificates/mine`)
      .pipe(map((res) => res.data));
  }

  downloadCertificatePdf(certificateId: string, download = true): Observable<Blob> {
    return this.http.get(
      `${this.api}/certificates/${encodeURIComponent(certificateId)}/pdf?download=${download ? 'true' : 'false'}`,
      { responseType: 'blob' },
    );
  }

  verifyCertificate(certificateCode: string): Observable<CertificateVerificationResult> {
    return this.http
      .get<ApiResponse<CertificateVerificationResult>>(
        `${this.api}/certificates/verify/${encodeURIComponent(certificateCode)}`,
      )
      .pipe(map((res) => res.data));
  }
}
