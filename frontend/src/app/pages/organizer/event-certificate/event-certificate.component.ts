import { CommonModule } from '@angular/common';
import {
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Subscription, firstValueFrom } from 'rxjs';
import {
  CertificateConfigurationStatus,
  CertificateFieldConfig,
  CertificateFieldKey,
  CertificateFontFamily,
  CertificateTemplateConfig,
  CertificateTextAlign,
  OrganizerCertificateTemplate,
} from '../../../core/certificates/certificate.models';
import { CertificateService } from '../../../core/certificates/certificate.service';
import { renderPdfFirstPageToImage } from '../../../core/certificates/pdf-preview.util';

export type WizardStep = 1 | 2 | 3 | 4;

interface DragState {
  mode: 'move' | 'resize';
  key: CertificateFieldKey;
  startClientX: number;
  startClientY: number;
  canvasRect: DOMRect;
  initialX: number;
  initialY: number;
  initialW: number;
}

function cloneConfig(cfg: CertificateTemplateConfig): CertificateTemplateConfig {
  return JSON.parse(JSON.stringify(cfg)) as CertificateTemplateConfig;
}

@Component({
  selector: 'app-event-certificate',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './event-certificate.component.html',
  styleUrl: './event-certificate.component.scss',
})
export class EventCertificateComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly certificateService = inject(CertificateService);

  readonly eventId = signal('');
  readonly loading = signal(true);
  readonly loadError = signal('');
  readonly actionError = signal('');
  readonly actionSuccess = signal('');

  readonly currentStep = signal<WizardStep>(1);
  readonly template = signal<OrganizerCertificateTemplate | null>(null);
  readonly config = signal<CertificateTemplateConfig | null>(null);

  // Upload & saving states
  readonly uploadingBackground = signal(false);
  readonly backgroundError = signal('');
  readonly dragOverBackground = signal(false);

  readonly saving = signal(false);
  readonly activating = signal(false);
  readonly downloadingSamplePdf = signal(false);

  // Preview resolution & fallback states
  readonly localPreviewUrl = signal<string | null>(null);
  readonly blobFallbackUrl = signal<string | null>(null);
  readonly previewLoading = signal(false);
  readonly previewReady = signal(false);
  readonly previewError = signal('');

  // Canvas & Editor interaction state
  readonly selectedFieldKey = signal<CertificateFieldKey>('attendeeName');
  readonly showAdvancedPositioning = signal(false);
  readonly undoStack = signal<CertificateTemplateConfig[]>([]);
  readonly editorCanvasWidth = signal(720);
  readonly previewCanvasWidth = signal(720);
  readonly previewLongName = signal(false);

  private routeSub?: Subscription;
  private resizeObserver?: ResizeObserver;
  private editorCanvasEl?: ElementRef<HTMLDivElement>;
  private previewCanvasEl?: ElementRef<HTMLDivElement>;
  private activeDrag: DragState | null = null;
  private ownedObjectUrls = new Set<string>();
  private fallbackAttemptedForUrl = new Set<string>();

  @ViewChild('editorCanvas')
  set editorCanvasRef(el: ElementRef<HTMLDivElement> | undefined) {
    this.editorCanvasEl = el;
    this.observeCanvases();
  }

  @ViewChild('previewCanvas')
  set previewCanvasRef(el: ElementRef<HTMLDivElement> | undefined) {
    this.previewCanvasEl = el;
    this.observeCanvases();
  }

  readonly fontOptions: Array<{ value: CertificateFontFamily; label: string }> = [
    { value: 'sans', label: 'Sans-Serif (Helvetica)' },
    { value: 'serif', label: 'Serif (Times)' },
    { value: 'mono', label: 'Monospace (Courier)' },
  ];

  readonly colorPresets = ['#1a1a1a', '#0f6e56', '#1e3a8a', '#7c2d12', '#4b5563', '#ffffff'];

  readonly configStatus = computed<CertificateConfigurationStatus>(
    () => this.template()?.configurationStatus ?? 'NOT_CONFIGURED',
  );

  readonly statusLabel = computed(() => {
    switch (this.configStatus()) {
      case 'ACTIVE':
        return 'Active';
      case 'DRAFT':
        return 'Draft';
      default:
        return 'Not Configured';
    }
  });

  readonly backgroundImageSrc = computed(() => {
    const t = this.template();
    if (!t || !t.hasBackground) return null;

    const local = this.localPreviewUrl();
    if (local) return local;

    if (t.backgroundMimeType === 'application/pdf') {
      return t.backgroundPreviewUrl || this.blobFallbackUrl();
    }
    return t.backgroundDataUrl || t.backgroundPreviewUrl || this.blobFallbackUrl();
  });

  readonly aspectRatioCss = computed(() => {
    const t = this.template();
    const w = t?.backgroundWidth || 1122;
    const h = t?.backgroundHeight || 794;
    return `${w} / ${h}`;
  });

  readonly orientationLabel = computed(() => {
    const t = this.template();
    if (!t?.backgroundWidth || !t?.backgroundHeight) return 'Landscape';
    if (t.backgroundWidth > t.backgroundHeight) return 'Landscape';
    if (t.backgroundHeight > t.backgroundWidth) return 'Portrait';
    return 'Square';
  });

  readonly attendeeField = computed(
    () => this.config()?.fields.find((f) => f.key === 'attendeeName') ?? null,
  );

  readonly certificateIdField = computed(
    () => this.config()?.fields.find((f) => f.key === 'certificateId') ?? null,
  );

  readonly selectedField = computed<CertificateFieldConfig | null>(
    () => this.config()?.fields.find((f) => f.key === this.selectedFieldKey()) ?? null,
  );

  readonly validationErrors = computed<string[]>(() => {
    const errors: string[] = [];
    const t = this.template();
    const attendee = this.attendeeField();
    if (!t?.hasBackground) {
      errors.push('Upload a valid complete certificate template (PDF, PNG, or JPG) first.');
    }
    if (!attendee || !attendee.enabled) {
      errors.push('Ensure the Attendee Full Name field is positioned on the certificate.');
    }
    return errors;
  });

  readonly canActivate = computed(() => this.validationErrors().length === 0);

  readonly steps: Array<{ step: WizardStep; title: string }> = [
    { step: 1, title: 'Background' },
    { step: 2, title: 'Customize Fields' },
    { step: 3, title: 'Preview' },
    { step: 4, title: 'Save & Activate' },
  ];

  private readonly boundPointerMove = (e: PointerEvent) => this.onGlobalPointerMove(e);
  private readonly boundPointerUp = () => this.onGlobalPointerUp();

  ngOnInit(): void {
    const parent = this.route.parent;
    if (parent) {
      this.routeSub = parent.paramMap.subscribe((params) => {
        const id = params.get('eventId') ?? '';
        if (id && id !== this.eventId()) {
          this.eventId.set(id);
          this.loadTemplate(id);
        }
      });
    } else {
      const id = this.route.snapshot.paramMap.get('eventId') ?? '';
      if (id) {
        this.eventId.set(id);
        this.loadTemplate(id);
      }
    }
  }

  ngOnDestroy(): void {
    this.routeSub?.unsubscribe();
    this.resizeObserver?.disconnect();
    window.removeEventListener('pointermove', this.boundPointerMove);
    window.removeEventListener('pointerup', this.boundPointerUp);
    this.revokeAllOwnedUrls();
  }

  private registerOwnedUrl(url: string): string {
    if (url.startsWith('blob:')) {
      this.ownedObjectUrls.add(url);
    }
    return url;
  }

  private revokeUrl(url: string | null): void {
    if (url && url.startsWith('blob:') && this.ownedObjectUrls.has(url)) {
      URL.revokeObjectURL(url);
      this.ownedObjectUrls.delete(url);
    }
  }

  private revokeAllOwnedUrls(): void {
    for (const url of this.ownedObjectUrls) {
      URL.revokeObjectURL(url);
    }
    this.ownedObjectUrls.clear();
  }

  private clearPreviewUrls(): void {
    this.revokeUrl(this.localPreviewUrl());
    this.revokeUrl(this.blobFallbackUrl());
    this.localPreviewUrl.set(null);
    this.blobFallbackUrl.set(null);
    this.previewReady.set(false);
    this.previewError.set('');
    this.fallbackAttemptedForUrl.clear();
  }

  private observeCanvases(): void {
    this.resizeObserver?.disconnect();
    if (typeof ResizeObserver === 'undefined') return;
    this.resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const width = entry.contentRect.width;
        if (width <= 0) continue;
        if (entry.target === this.editorCanvasEl?.nativeElement) {
          this.editorCanvasWidth.set(width);
        } else if (entry.target === this.previewCanvasEl?.nativeElement) {
          this.previewCanvasWidth.set(width);
        }
      }
    });
    if (this.editorCanvasEl?.nativeElement) {
      this.resizeObserver.observe(this.editorCanvasEl.nativeElement);
      this.editorCanvasWidth.set(
        this.editorCanvasEl.nativeElement.getBoundingClientRect().width || 720,
      );
    }
    if (this.previewCanvasEl?.nativeElement) {
      this.resizeObserver.observe(this.previewCanvasEl.nativeElement);
      this.previewCanvasWidth.set(
        this.previewCanvasEl.nativeElement.getBoundingClientRect().width || 720,
      );
    }
  }

  loadTemplate(eventId = this.eventId()): void {
    if (!eventId) return;
    this.loading.set(true);
    this.loadError.set('');
    this.certificateService.getTemplate(eventId).subscribe({
      next: async (data) => {
        this.clearPreviewUrls();
        this.applyTemplateResponse(data, true);
        if (data.hasBackground && this.currentStep() === 1) {
          this.currentStep.set(2);
          setTimeout(() => this.observeCanvases(), 0);
        }
        this.loading.set(false);
        await this.ensurePreviewAvailable(eventId, data);
      },
      error: (err: { error?: { message?: string } }) => {
        this.loading.set(false);
        this.loadError.set(
          err.error?.message || 'Unable to load certificate configuration.',
        );
      },
    });
  }

  private applyTemplateResponse(
    data: OrganizerCertificateTemplate,
    resetConfig = true,
  ): void {
    this.template.set(data);
    if (resetConfig || !this.config()) {
      this.config.set(cloneConfig(data.config));
      this.undoStack.set([]);
    }
  }

  async ensurePreviewAvailable(
    eventId = this.eventId(),
    data = this.template(),
  ): Promise<void> {
    if (!data?.hasBackground) {
      this.previewLoading.set(false);
      this.previewReady.set(false);
      this.previewError.set('');
      return;
    }

    if (this.backgroundImageSrc()) {
      this.previewError.set('');
      return;
    }

    await this.fetchPreviewFromBackend(eventId);
  }

  async retryPreviewLoad(): Promise<void> {
    const id = this.eventId();
    if (!id) return;
    this.previewError.set('');
    this.previewReady.set(false);
    this.fallbackAttemptedForUrl.clear();
    await this.fetchPreviewFromBackend(id);
  }

  private async fetchPreviewFromBackend(eventId: string): Promise<void> {
    if (!eventId || this.previewLoading()) return;
    this.previewLoading.set(true);
    this.previewError.set('');
    try {
      const blob = await firstValueFrom(
        this.certificateService.getTemplateBackgroundBlob(eventId),
      );
      if (!blob || blob.size === 0) {
        throw new Error('Uploaded certificate template file is empty.');
      }

      const tpl = this.template();
      const isPdf =
        tpl?.backgroundMimeType === 'application/pdf' ||
        blob.type === 'application/pdf';

      if (isPdf) {
        const buffer = await blob.arrayBuffer();
        const rendered = await renderPdfFirstPageToImage(buffer);
        this.revokeUrl(this.blobFallbackUrl());
        this.blobFallbackUrl.set(rendered.dataUrl);
        this.template.update((prev) =>
          prev
            ? {
                ...prev,
                backgroundPreviewUrl: rendered.dataUrl,
                backgroundWidth: prev.backgroundWidth || rendered.width,
                backgroundHeight: prev.backgroundHeight || rendered.height,
              }
            : prev,
        );
      } else {
        const objectUrl = this.registerOwnedUrl(URL.createObjectURL(blob));
        this.revokeUrl(this.blobFallbackUrl());
        this.blobFallbackUrl.set(objectUrl);
      }
      this.previewReady.set(true);
    } catch {
      this.previewReady.set(false);
      this.previewError.set(
        'Could not load the uploaded certificate template preview. Click Retry to load it again, or re-upload your template in Step 1.',
      );
    } finally {
      this.previewLoading.set(false);
    }
  }

  onPreviewImageLoad(): void {
    this.previewLoading.set(false);
    this.previewError.set('');
    this.previewReady.set(true);
    setTimeout(() => this.observeCanvases(), 0);
  }

  onPreviewImageError(): void {
    const currentSrc = this.backgroundImageSrc();
    if (
      currentSrc &&
      !this.fallbackAttemptedForUrl.has(currentSrc) &&
      this.template()?.hasBackground
    ) {
      this.fallbackAttemptedForUrl.add(currentSrc);
      if (this.localPreviewUrl() === currentSrc) {
        this.revokeUrl(this.localPreviewUrl());
        this.localPreviewUrl.set(null);
      }
      void this.fetchPreviewFromBackend(this.eventId());
      return;
    }

    this.previewLoading.set(false);
    this.previewReady.set(false);
    this.previewError.set(
      'Unable to display the uploaded certificate template preview. Click Retry or upload a new file in Step 1.',
    );
  }

  goToStep(step: WizardStep): void {
    if (step > 1 && !this.template()?.hasBackground) {
      this.backgroundError.set(
        'Please upload your complete certificate template first before continuing.',
      );
      this.currentStep.set(1);
      return;
    }
    this.actionError.set('');
    this.actionSuccess.set('');
    this.currentStep.set(step);
    if (step >= 2) {
      void this.ensurePreviewAvailable();
    }
    setTimeout(() => this.observeCanvases(), 0);
  }

  isStepAccessible(step: WizardStep): boolean {
    if (step === 1) return true;
    return Boolean(this.template()?.hasBackground);
  }

  // ---- Step 1: Complete Certificate Template Upload ----

  onBackgroundDragOver(event: DragEvent): void {
    event.preventDefault();
    this.dragOverBackground.set(true);
  }

  onBackgroundDragLeave(event: DragEvent): void {
    event.preventDefault();
    this.dragOverBackground.set(false);
  }

  onBackgroundDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragOverBackground.set(false);
    const file = event.dataTransfer?.files?.[0];
    if (file) {
      void this.handleBackgroundFile(file);
    }
  }

  onBackgroundFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) {
      void this.handleBackgroundFile(file);
    }
  }

  async handleBackgroundFile(file: File): Promise<void> {
    this.backgroundError.set('');
    this.actionError.set('');
    this.actionSuccess.set('');

    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    const isPdf = file.type === 'application/pdf' || ext === 'pdf';
    const isPng = file.type === 'image/png' || ext === 'png';
    const isJpg =
      file.type === 'image/jpeg' ||
      file.type === 'image/jpg' ||
      ext === 'jpg' ||
      ext === 'jpeg';

    if (!isPdf && !isPng && !isJpg) {
      this.backgroundError.set(
        'Unsupported file type. Please upload a PDF, PNG, or JPG/JPEG certificate template.',
      );
      return;
    }

    if (file.size > 8 * 1024 * 1024) {
      this.backgroundError.set(
        'File is too large. Please upload a certificate template that is 8MB or smaller.',
      );
      return;
    }

    this.uploadingBackground.set(true);
    this.previewLoading.set(true);
    this.previewError.set('');
    this.previewReady.set(false);
    this.fallbackAttemptedForUrl.clear();

    try {
      let meta: { previewDataUrl?: string; width?: number; height?: number } = {};
      let localUrl: string;

      if (isPdf) {
        try {
          const rendered = await renderPdfFirstPageToImage(file);
          meta = {
            previewDataUrl: rendered.dataUrl,
            width: rendered.width,
            height: rendered.height,
          };
          localUrl = rendered.dataUrl;
        } catch {
          this.previewLoading.set(false);
          this.backgroundError.set(
            'Could not render the selected PDF file. Please verify it is a valid, unencrypted PDF.',
          );
          this.uploadingBackground.set(false);
          return;
        }
      } else {
        const dims = await this.readImageDimensions(file);
        meta = { width: dims.width, height: dims.height };
        localUrl = await this.readFileAsDataUrl(file);
      }

      this.revokeUrl(this.localPreviewUrl());
      this.revokeUrl(this.blobFallbackUrl());
      this.blobFallbackUrl.set(null);
      this.localPreviewUrl.set(localUrl);
      this.previewReady.set(true);

      const updated = await firstValueFrom(
        this.certificateService.uploadBackground(this.eventId(), file, meta),
      );
      this.applyTemplateResponse(updated, false);
      this.previewLoading.set(false);
      this.actionSuccess.set(
        'Certificate template uploaded! Click Continue to Step 2: Customize Fields to position Attendee Full Name and Certificate ID.',
      );
      setTimeout(() => this.observeCanvases(), 0);
    } catch (err: any) {
      this.previewLoading.set(false);
      this.backgroundError.set(
        err?.error?.message ||
          'Failed to upload certificate template. Please try again.',
      );
    } finally {
      this.uploadingBackground.set(false);
    }
  }

  removeBackground(): void {
    this.backgroundError.set('');
    this.uploadingBackground.set(true);
    this.certificateService.removeBackground(this.eventId()).subscribe({
      next: (updated) => {
        this.uploadingBackground.set(false);
        this.clearPreviewUrls();
        this.applyTemplateResponse(updated, true);
        this.currentStep.set(1);
      },
      error: (err: { error?: { message?: string } }) => {
        this.uploadingBackground.set(false);
        this.backgroundError.set(
          err.error?.message || 'Could not remove certificate template.',
        );
      },
    });
  }

  private readFileAsDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          resolve(reader.result);
        } else {
          reject(new Error('Could not read file contents.'));
        }
      };
      reader.onerror = () => reject(new Error('Could not read file contents.'));
      reader.readAsDataURL(file);
    });
  }

  private readImageDimensions(file: File): Promise<{ width: number; height: number }> {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const dims = {
          width: img.naturalWidth || 1122,
          height: img.naturalHeight || 794,
        };
        URL.revokeObjectURL(url);
        resolve(dims);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('Invalid image file'));
      };
      img.src = url;
    });
  }

  // ---- Step 2: Interactive Editor (Only Attendee Full Name & Certificate ID) ----

  toggleFieldEnabled(key: CertificateFieldKey, enabled: boolean): void {
    const cfg = this.config();
    if (!cfg) return;
    const target = cfg.fields.find((f) => f.key === key);
    if (!target || (target.required && !enabled)) return;

    this.pushUndoState();
    this.updateField(key, { enabled });
    if (enabled) {
      this.selectedFieldKey.set(key);
    } else if (this.selectedFieldKey() === key) {
      this.selectedFieldKey.set('attendeeName');
    }
  }

  private pushUndoState(): void {
    const cfg = this.config();
    if (!cfg) return;
    this.undoStack.update((stack) => [...stack.slice(-19), cloneConfig(cfg)]);
  }

  undo(): void {
    const stack = this.undoStack();
    if (stack.length === 0) return;
    const previous = stack[stack.length - 1];
    this.undoStack.set(stack.slice(0, -1));
    this.config.set(previous);
  }

  resetPositions(): void {
    const cfg = this.config();
    if (!cfg) return;
    this.pushUndoState();
    const defaults: Record<CertificateFieldKey, { x: number; y: number; width: number }> = {
      attendeeName: { x: 15, y: 44, width: 70 },
      certificateId: { x: 10, y: 88, width: 30 },
    };
    this.config.set({
      fields: cfg.fields.map((f) => ({
        ...f,
        ...defaults[f.key],
      })),
    });
  }

  updateField(
    key: CertificateFieldKey,
    patch: Partial<CertificateFieldConfig>,
    recordUndo = false,
  ): void {
    const cfg = this.config();
    if (!cfg) return;
    if (recordUndo) this.pushUndoState();
    this.config.set({
      ...cfg,
      fields: cfg.fields.map((f) => (f.key === key ? { ...f, ...patch } : f)),
    });
  }

  startPointerInteraction(
    event: PointerEvent,
    key: CertificateFieldKey,
    mode: 'move' | 'resize',
  ): void {
    event.preventDefault();
    event.stopPropagation();
    this.selectedFieldKey.set(key);

    const canvas = this.editorCanvasEl?.nativeElement;
    const cfg = this.config();
    if (!canvas || !cfg) return;

    const field = cfg.fields.find((item) => item.key === key);
    if (!field) return;

    this.pushUndoState();
    const rect = canvas.getBoundingClientRect();

    this.activeDrag = {
      mode,
      key,
      startClientX: event.clientX,
      startClientY: event.clientY,
      canvasRect: rect,
      initialX: field.x,
      initialY: field.y,
      initialW: field.width,
    };

    window.addEventListener('pointermove', this.boundPointerMove);
    window.addEventListener('pointerup', this.boundPointerUp);
  }

  private onGlobalPointerMove(event: PointerEvent): void {
    const drag = this.activeDrag;
    if (!drag) return;

    const dxPct =
      ((event.clientX - drag.startClientX) / Math.max(1, drag.canvasRect.width)) * 100;
    const dyPct =
      ((event.clientY - drag.startClientY) / Math.max(1, drag.canvasRect.height)) * 100;

    const round1 = (v: number) => Math.round(v * 10) / 10;
    const clamp = (v: number, min: number, max: number) =>
      Math.min(max, Math.max(min, v));

    if (drag.mode === 'move') {
      const nextX = round1(clamp(drag.initialX + dxPct, 0, 100 - drag.initialW));
      const nextY = round1(clamp(drag.initialY + dyPct, 0, 94));
      this.updateField(drag.key, { x: nextX, y: nextY });
    } else {
      const nextW = round1(clamp(drag.initialW + dxPct, 10, 100 - drag.initialX));
      this.updateField(drag.key, { width: nextW });
    }
  }

  private onGlobalPointerUp(): void {
    this.activeDrag = null;
    window.removeEventListener('pointermove', this.boundPointerMove);
    window.removeEventListener('pointerup', this.boundPointerUp);
  }

  getSampleValue(key: CertificateFieldKey): string {
    if (key === 'attendeeName') {
      return this.previewLongName()
        ? 'Maria Cristina Evangelista-Villanueva III'
        : 'Juan Dela Cruz';
    }
    return 'CERT-2026-00001';
  }

  getFontCss(family: CertificateFontFamily): string {
    switch (family) {
      case 'serif':
        return "Georgia, 'Times New Roman', serif";
      case 'mono':
        return "'Courier New', Courier, monospace";
      default:
        return "'Helvetica Neue', Arial, sans-serif";
    }
  }

  getRenderedFontPx(fontSize: number, forPreview = false): number {
    const width = forPreview
      ? this.previewCanvasWidth()
      : this.editorCanvasWidth();
    return Math.max(7, (fontSize / 1000) * width);
  }

  setAlign(key: CertificateFieldKey, align: CertificateTextAlign): void {
    this.updateField(key, { align }, true);
  }

  // ---- Step 3 & Step 4: Preview, Save, Activate, Pause ----

  saveDraft(): void {
    const cfg = this.config();
    if (!cfg || this.saving()) return;

    this.saving.set(true);
    this.actionError.set('');
    this.actionSuccess.set('');

    this.certificateService
      .saveTemplate(this.eventId(), {
        backgroundPreviewUrl:
          this.template()?.backgroundPreviewUrl ??
          this.blobFallbackUrl() ??
          undefined,
        config: cfg,
      })
      .subscribe({
        next: (updated) => {
          this.saving.set(false);
          this.applyTemplateResponse(updated, true);
          this.actionSuccess.set(
            updated.configurationStatus === 'ACTIVE'
              ? 'Active certificate configuration updated. Future certificates will use the updated design.'
              : 'Certificate configuration saved as draft.',
          );
        },
        error: (err: { error?: { message?: string } }) => {
          this.saving.set(false);
          this.actionError.set(
            err.error?.message || 'Could not save certificate configuration.',
          );
        },
      });
  }

  activateCertificate(): void {
    const cfg = this.config();
    if (!cfg || this.activating()) return;
    if (!this.canActivate()) {
      this.actionError.set(this.validationErrors()[0]);
      return;
    }

    this.activating.set(true);
    this.actionError.set('');
    this.actionSuccess.set('');

    this.certificateService
      .activateTemplate(this.eventId(), {
        backgroundPreviewUrl:
          this.template()?.backgroundPreviewUrl ??
          this.blobFallbackUrl() ??
          undefined,
        config: cfg,
      })
      .subscribe({
        next: (updated) => {
          this.activating.set(false);
          this.applyTemplateResponse(updated, true);
          this.currentStep.set(4);
          this.actionSuccess.set(
            'Certificate configuration is now Active! Eligible attendees will automatically receive personalized certificates upon completing all required booths.',
          );
        },
        error: (err: { error?: { message?: string } }) => {
          this.activating.set(false);
          this.actionError.set(
            err.error?.message || 'Could not activate certificate configuration.',
          );
        },
      });
  }

  deactivateCertificate(): void {
    if (this.activating()) return;
    this.activating.set(true);
    this.actionError.set('');
    this.actionSuccess.set('');

    this.certificateService.deactivateTemplate(this.eventId()).subscribe({
      next: (updated) => {
        this.activating.set(false);
        this.applyTemplateResponse(updated, true);
        this.actionSuccess.set(
          'Certificate switched to Draft. Previously issued certificates remain accessible, and no new certificates will be auto-issued until reactivated.',
        );
      },
      error: (err: { error?: { message?: string } }) => {
        this.activating.set(false);
        this.actionError.set(
          err.error?.message || 'Could not pause certificate issuance.',
        );
      },
    });
  }

  async downloadSamplePdf(): Promise<void> {
    if (this.downloadingSamplePdf()) return;
    const cfg = this.config();
    if (!cfg) return;

    this.downloadingSamplePdf.set(true);
    this.actionError.set('');
    try {
      const saved = await firstValueFrom(
        this.certificateService.saveTemplate(this.eventId(), {
          backgroundPreviewUrl:
            this.template()?.backgroundPreviewUrl ??
            this.blobFallbackUrl() ??
            undefined,
          config: cfg,
        }),
      );
      this.applyTemplateResponse(saved, true);

      const blob = await firstValueFrom(
        this.certificateService.downloadSamplePreviewPdf(this.eventId()),
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'certificate-sample-preview.pdf';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      this.actionError.set(
        err?.error?.message || 'Unable to generate sample preview PDF.',
      );
    } finally {
      this.downloadingSamplePdf.set(false);
    }
  }
}
