import { CommonModule, DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { CertificateVerificationResult } from '../../../core/certificates/certificate.models';
import { CertificateService } from '../../../core/certificates/certificate.service';

@Component({
  selector: 'app-certificate-verify',
  standalone: true,
  imports: [CommonModule, DatePipe, RouterLink],
  templateUrl: './certificate-verify.component.html',
  styleUrl: './certificate-verify.component.scss',
})
export class CertificateVerifyComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly certificateService = inject(CertificateService);

  readonly loading = signal(true);
  readonly error = signal('');
  readonly result = signal<CertificateVerificationResult | null>(null);
  readonly queriedCode = signal('');

  ngOnInit(): void {
    this.route.paramMap.subscribe((params) => {
      const code = params.get('certificateCode')?.trim() ?? '';
      this.queriedCode.set(code);
      if (!code) {
        this.loading.set(false);
        this.error.set('No certificate code provided.');
        return;
      }
      this.verify(code);
    });
  }

  private verify(code: string): void {
    this.loading.set(true);
    this.error.set('');
    this.result.set(null);

    this.certificateService.verifyCertificate(code).subscribe({
      next: (data) => {
        this.result.set(data);
        this.loading.set(false);
      },
      error: (err: { error?: { message?: string } }) => {
        this.loading.set(false);
        this.error.set(
          err?.error?.message ||
            `Certificate "${code}" could not be verified or does not exist.`,
        );
      },
    });
  }
}
