import { CommonModule, DatePipe } from '@angular/common';
import { Component, computed, inject, input, output, signal } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { firstValueFrom } from 'rxjs';
import { CertificationSummary } from '../../core/attendee/attendee-progress.models';
import {
  AttendeeCertificateStatus,
  IssuedCertificateSummary,
} from '../../core/certificates/certificate.models';
import { CertificateService } from '../../core/certificates/certificate.service';
import { renderPdfFirstPageToImage } from '../../core/certificates/pdf-preview.util';

@Component({
  selector: 'app-event-certificate-card',
  standalone: true,
  imports: [CommonModule, DatePipe],
  templateUrl: './event-certificate-card.component.html',
  styleUrl: './event-certificate-card.component.scss',
})
export class EventCertificateCardComponent {
  private readonly certificateService = inject(CertificateService);
  private readonly sanitizer = inject(DomSanitizer);

  readonly status = input<AttendeeCertificateStatus | null>(null);
  readonly loading = input(false);
  readonly error = input('');
  readonly fallbackCertification = input<CertificationSummary | null>(null);

  readonly retry = output<void>();

  readonly downloading = signal(false);
  readonly actionError = signal('');

  // In-app Certificate Viewer Modal
  readonly viewerOpen = signal(false);
  readonly viewerLoading = signal(false);
  readonly viewerError = signal('');
  readonly viewerImageUrl = signal<string | null>(null);
  readonly viewerPdfSafeUrl = signal<SafeResourceUrl | null>(null);
  private rawViewerBlobUrl: string | null = null;

  readonly certSummary = computed<CertificationSummary | null>(
    () => this.status()?.certification ?? this.fallbackCertification(),
  );

  readonly remainingCount = computed(() => {
    const c = this.certSummary();
    if (!c) return 0;
    return Math.max(0, c.requiredTotalCount - c.requiredVisitedCount);
  });

  async viewCertificate(cert: IssuedCertificateSummary): Promise<void> {
    this.viewerOpen.set(true);
    this.viewerLoading.set(true);
    this.viewerError.set('');
    this.viewerImageUrl.set(null);
    this.revokeViewerUrl();

    try {
      const blob = await firstValueFrom(
        this.certificateService.downloadCertificatePdf(cert.id, false),
      );
      this.rawViewerBlobUrl = URL.createObjectURL(blob);
      this.viewerPdfSafeUrl.set(
        this.sanitizer.bypassSecurityTrustResourceUrl(this.rawViewerBlobUrl),
      );

      try {
        const rendered = await renderPdfFirstPageToImage(await blob.arrayBuffer());
        this.viewerImageUrl.set(rendered.dataUrl);
      } catch {
        // Fallback to iframe PDF embed if canvas render fails
      }
    } catch (err: any) {
      this.viewerError.set(
        err?.error?.message || 'Unable to load your certificate preview. Try downloading the PDF instead.',
      );
    } finally {
      this.viewerLoading.set(false);
    }
  }

  closeViewer(): void {
    this.viewerOpen.set(false);
    this.viewerImageUrl.set(null);
    this.revokeViewerUrl();
  }

  private revokeViewerUrl(): void {
    if (this.rawViewerBlobUrl) {
      URL.revokeObjectURL(this.rawViewerBlobUrl);
      this.rawViewerBlobUrl = null;
    }
    this.viewerPdfSafeUrl.set(null);
  }

  async downloadCertificate(cert: IssuedCertificateSummary): Promise<void> {
    if (this.downloading()) return;
    this.downloading.set(true);
    this.actionError.set('');
    try {
      const blob = await firstValueFrom(
        this.certificateService.downloadCertificatePdf(cert.id, true),
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${cert.certificateCode}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      this.actionError.set(
        err?.error?.message || 'Unable to download your certificate PDF right now.',
      );
    } finally {
      this.downloading.set(false);
    }
  }
}
