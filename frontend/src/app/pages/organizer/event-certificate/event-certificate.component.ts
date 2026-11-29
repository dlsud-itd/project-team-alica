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
import QRCode from 'qrcode';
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

type WizardStep = 1 | 2 | 3 | 4 | 5;
type SelectedCanvasItem =
  | { kind: 'field'; key: CertificateFieldKey }
  | { kind: 'signature' }
  | { kind: 'qrCode' };

interface DragState {
  mode: 'move' | 'resize';
  target: SelectedCanvasItem;
  startClientX: number;
  startClientY: number;
  canvasRect: DOMRect;
  initialX: number;
  initialY: number;
  initialW: number;
  initialH: number;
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
  readonly signatoryName = signal('');
  readonly signatoryPosition = signal('');

  // Upload & saving states
  readonly uploadingBackground = signal(false);
  readonly backgroundError = signal('');
  readonly dragOverBackground = signal(false);

  readonly uploadingSignature = signal(false);
  readonly signatureError = signal('');
  readonly dragOverSignature = signal(false);

  readonly saving = signal(false);
  readonly activating = signal(false);
  readonly downloadingSamplePdf = signal(false);

  // Canvas & Editor interaction state
  readonly selectedItem = signal<SelectedCanvasItem>({
    kind: 'field',
    key: 'attendeeName',
  });
  readonly showAdvancedPositioning = signal(false);
  readonly undoStack = signal<CertificateTemplateConfig[]>([]);
  readonly editorCanvasWidth = signal(720);
  readonly previewCanvasWidth = signal(720);
  readonly sampleQrDataUrl = signal<string>('');
  readonly pdfPreviewLoading = signal(false);

  private routeSub?: Subscription;
  private resizeObserver?: ResizeObserver;
  private editorCanvasEl?: ElementRef<HTMLDivElement>;
  private previewCanvasEl?: ElementRef<HTMLDivElement>;
  private activeDrag: DragState | null = null;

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
    if (t.backgroundMimeType === 'application/pdf') {
      return t.backgroundPreviewUrl;
    }
    return t.backgroundDataUrl;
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

  readonly validationErrors = computed<string[]>(() => {
    const errors: string[] = [];
    const t = this.template();
    const cfg = this.config();
    if (!t?.hasBackground) {
      errors.push('Upload a valid certificate background (PDF, PNG, or JPG) in Step 1.');
    }
    const attendee = cfg?.fields.find((f) => f.key === 'attendeeName');
    if (!attendee || !attendee.enabled) {
      errors.push('Enable and position the Attendee Full Name field in Step 3.');
    }
    return errors;
  });

  readonly canActivate = computed(() => this.validationErrors().length === 0);

  readonly selectedField = computed<CertificateFieldConfig | null>(() => {
    const sel = this.selectedItem();
    if (sel.kind !== 'field') return null;
    return this.config()?.fields.find((f) => f.key === sel.key) ?? null;
  });

  readonly steps = [
    { step: 1 as WizardStep, title: 'Background' },
    { step: 2 as WizardStep, title: 'Signatory' },
    { step: 3 as WizardStep, title: 'Customize Fields' },
    { step: 4 as WizardStep, title: 'Preview' },
    { step: 5 as WizardStep, title: 'Save & Activate' },
  ];

  private readonly boundPointerMove = (e: PointerEvent) => this.onGlobalPointerMove(e);
  private readonly boundPointerUp = () => this.onGlobalPointerUp();

  ngOnInit(): void {
    this.generateSampleQr();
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
  }

  private async generateSampleQr(): Promise<void> {
    try {
      const url = `${window.location.origin}/certificates/verify/CERT-2026-00001`;
      const dataUrl = await QRCode.toDataURL(url, {
        width: 240,
        margin: 1,
        errorCorrectionLevel: 'M',
      });
      this.sampleQrDataUrl.set(dataUrl);
    } catch {
      this.sampleQrDataUrl.set('');
    }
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
        this.applyTemplateResponse(data);
        this.loading.set(false);
        if (
          data.hasBackground &&
          data.backgroundMimeType === 'application/pdf' &&
          !data.backgroundPreviewUrl
        ) {
          await this.hydratePdfPreview(eventId);
        }
      },
      error: (err: { error?: { message?: string } }) => {
        this.loading.set(false);
        this.loadError.set(
          err.error?.message || 'Unable to load certificate configuration.',
        );
      },
    });
  }

  private applyTemplateResponse(data: OrganizerCertificateTemplate): void {
    this.template.set(data);
    this.config.set(cloneConfig(data.config));
    this.signatoryName.set(data.signatoryName || '');
    this.signatoryPosition.set(data.signatoryPosition || '');
    this.undoStack.set([]);
  }

  private async hydratePdfPreview(eventId: string): Promise<void> {
    this.pdfPreviewLoading.set(true);
    try {
      const blob = await firstValueFrom(
        this.certificateService.getTemplateBackgroundBlob(eventId),
      );
      const buffer = await blob.arrayBuffer();
      const rendered = await renderPdfFirstPageToImage(buffer);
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
    } catch {
      // Non-fatal: preview message explains PDF will still generate
    } finally {
      this.pdfPreviewLoading.set(false);
    }
  }

  goToStep(step: WizardStep): void {
    if (step > 1 && !this.template()?.hasBackground) {
      this.backgroundError.set(
        'Please upload a certificate background first before continuing.',
      );
      this.currentStep.set(1);
      return;
    }
    this.actionError.set('');
    this.actionSuccess.set('');
    this.currentStep.set(step);
    setTimeout(() => this.observeCanvases(), 0);
  }

  isStepAccessible(step: WizardStep): boolean {
    if (step === 1) return true;
    return Boolean(this.template()?.hasBackground);
  }

  // ---- Step 1: Background Upload ----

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
        'Unsupported file type. Please upload a PDF, PNG, or JPG/JPEG certificate design.',
      );
      return;
    }

    if (file.size > 8 * 1024 * 1024) {
      this.backgroundError.set(
        'File is too large. Please upload a certificate design that is 8MB or smaller.',
      );
      return;
    }

    this.uploadingBackground.set(true);
    try {
      let meta: { previewDataUrl?: string; width?: number; height?: number } = {};
      if (isPdf) {
        try {
          const rendered = await renderPdfFirstPageToImage(file);
          meta = {
            previewDataUrl: rendered.dataUrl,
            width: rendered.width,
            height: rendered.height,
          };
        } catch {
          this.backgroundError.set(
            'Could not read the selected PDF file. Please verify it is a valid, unencrypted PDF.',
          );
          this.uploadingBackground.set(false);
          return;
        }
      } else {
        const dims = await this.readImageDimensions(file);
        meta = { width: dims.width, height: dims.height };
      }

      const updated = await firstValueFrom(
        this.certificateService.uploadBackground(this.eventId(), file, meta),
      );
      this.applyTemplateResponse(updated);
      this.actionSuccess.set('Certificate background uploaded.');
    } catch (err: any) {
      this.backgroundError.set(
        err?.error?.message ||
          'Failed to upload certificate background. Please try again.',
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
        this.applyTemplateResponse(updated);
        this.currentStep.set(1);
      },
      error: (err: { error?: { message?: string } }) => {
        this.uploadingBackground.set(false);
        this.backgroundError.set(
          err.error?.message || 'Could not remove background.',
        );
      },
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

  // ---- Step 2: Signature & Signatory Details ----

  onSignatureDragOver(event: DragEvent): void {
    event.preventDefault();
    this.dragOverSignature.set(true);
  }

  onSignatureDragLeave(event: DragEvent): void {
    event.preventDefault();
    this.dragOverSignature.set(false);
  }

  onSignatureDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragOverSignature.set(false);
    const file = event.dataTransfer?.files?.[0];
    if (file) {
      void this.handleSignatureFile(file);
    }
  }

  onSignatureFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) {
      void this.handleSignatureFile(file);
    }
  }

  async handleSignatureFile(file: File): Promise<void> {
    this.signatureError.set('');
    this.actionError.set('');

    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    const isPng = file.type === 'image/png' || ext === 'png';
    const isJpg =
      file.type === 'image/jpeg' ||
      file.type === 'image/jpg' ||
      ext === 'jpg' ||
      ext === 'jpeg';

    if (!isPng && !isJpg) {
      this.signatureError.set(
        'Unsupported signature format. Please upload a PNG (transparent recommended) or JPG/JPEG image.',
      );
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      this.signatureError.set('Signature image must be 4MB or smaller.');
      return;
    }

    this.uploadingSignature.set(true);
    try {
      const dims = await this.readImageDimensions(file);
      const updated = await firstValueFrom(
        this.certificateService.uploadSignature(this.eventId(), file, dims),
      );
      // Preserve unsaved signatory text edits & field layout while updating signature bytes
      const currentCfg = this.config();
      const merged = cloneConfig(currentCfg ?? updated.config);
      merged.signature.enabled = true;
      this.template.set(updated);
      this.config.set(merged);
      this.selectedItem.set({ kind: 'signature' });
    } catch (err: any) {
      this.signatureError.set(
        err?.error?.message || 'Failed to upload signature image.',
      );
    } finally {
      this.uploadingSignature.set(false);
    }
  }

  removeSignature(): void {
    this.signatureError.set('');
    this.uploadingSignature.set(true);
    this.certificateService.removeSignature(this.eventId()).subscribe({
      next: (updated) => {
        this.uploadingSignature.set(false);
        const currentCfg = this.config();
        const merged = cloneConfig(currentCfg ?? updated.config);
        merged.signature.enabled = false;
        this.template.set(updated);
        this.config.set(merged);
        if (this.selectedItem().kind === 'signature') {
          this.selectedItem.set({ kind: 'field', key: 'attendeeName' });
        }
      },
      error: (err: { error?: { message?: string } }) => {
        this.uploadingSignature.set(false);
        this.signatureError.set(
          err.error?.message || 'Could not remove signature.',
        );
      },
    });
  }

  isFieldEnabled(key: CertificateFieldKey): boolean {
    return Boolean(this.config()?.fields.find((f) => f.key === key)?.enabled);
  }

  toggleFieldEnabled(key: CertificateFieldKey, enabled: boolean): void {
    const cfg = this.config();
    if (!cfg) return;
    const target = cfg.fields.find((f) => f.key === key);
    if (!target) return;
    if (target.required && !enabled) return;

    this.pushUndoState();
    this.updateField(key, { enabled });
    if (enabled) {
      this.selectedItem.set({ kind: 'field', key });
    }
  }

  toggleSignatureEnabled(enabled: boolean): void {
    const cfg = this.config();
    if (!cfg || !this.template()?.hasSignature) return;
    this.pushUndoState();
    this.config.set({
      ...cfg,
      signature: { ...cfg.signature, enabled },
    });
    if (enabled) {
      this.selectedItem.set({ kind: 'signature' });
    }
  }

  toggleQrEnabled(enabled: boolean): void {
    const cfg = this.config();
    if (!cfg) return;
    this.pushUndoState();
    this.config.set({
      ...cfg,
      qrCode: { ...cfg.qrCode, enabled },
    });
    if (enabled) {
      this.selectedItem.set({ kind: 'qrCode' });
    }
  }

  // ---- Step 3: Interactive Editor & Styling ----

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
      attendeeName: { x: 15, y: 42, width: 70 },
      eventName: { x: 15, y: 55, width: 70 },
      eventDate: { x: 20, y: 62, width: 60 },
      dateIssued: { x: 10, y: 83, width: 28 },
      certificateId: { x: 10, y: 88, width: 30 },
      signatoryName: { x: 56, y: 78, width: 32 },
      signatoryPosition: { x: 56, y: 83, width: 32 },
    };
    this.config.set({
      fields: cfg.fields.map((f) => ({
        ...f,
        ...defaults[f.key],
      })),
      signature: { ...cfg.signature, x: 62, y: 66, width: 20, height: 11 },
      qrCode: { ...cfg.qrCode, x: 84, y: 78, size: 10 },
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

  updateSignaturePlacement(
    patch: Partial<CertificateTemplateConfig['signature']>,
    recordUndo = false,
  ): void {
    const cfg = this.config();
    if (!cfg) return;
    if (recordUndo) this.pushUndoState();
    this.config.set({
      ...cfg,
      signature: { ...cfg.signature, ...patch },
    });
  }

  updateQrPlacement(
    patch: Partial<CertificateTemplateConfig['qrCode']>,
    recordUndo = false,
  ): void {
    const cfg = this.config();
    if (!cfg) return;
    if (recordUndo) this.pushUndoState();
    this.config.set({
      ...cfg,
      qrCode: { ...cfg.qrCode, ...patch },
    });
  }

  isSelectedField(key: CertificateFieldKey): boolean {
    const sel = this.selectedItem();
    return sel.kind === 'field' && sel.key === key;
  }

  isSelectedSignature(): boolean {
    return this.selectedItem().kind === 'signature';
  }

  isSelectedQr(): boolean {
    return this.selectedItem().kind === 'qrCode';
  }

  startPointerInteraction(
    event: PointerEvent,
    target: SelectedCanvasItem,
    mode: 'move' | 'resize',
  ): void {
    event.preventDefault();
    event.stopPropagation();
    this.selectedItem.set(target);

    const canvas = this.editorCanvasEl?.nativeElement;
    const cfg = this.config();
    if (!canvas || !cfg) return;

    this.pushUndoState();
    const rect = canvas.getBoundingClientRect();

    let initialX = 0;
    let initialY = 0;
    let initialW = 20;
    let initialH = 10;

    if (target.kind === 'field') {
      const f = cfg.fields.find((item) => item.key === target.key);
      if (!f) return;
      initialX = f.x;
      initialY = f.y;
      initialW = f.width;
    } else if (target.kind === 'signature') {
      initialX = cfg.signature.x;
      initialY = cfg.signature.y;
      initialW = cfg.signature.width;
      initialH = cfg.signature.height;
    } else {
      initialX = cfg.qrCode.x;
      initialY = cfg.qrCode.y;
      initialW = cfg.qrCode.size;
      initialH = cfg.qrCode.size;
    }

    this.activeDrag = {
      mode,
      target,
      startClientX: event.clientX,
      startClientY: event.clientY,
      canvasRect: rect,
      initialX,
      initialY,
      initialW,
      initialH,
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

    if (drag.target.kind === 'field') {
      if (drag.mode === 'move') {
        const nextX = round1(clamp(drag.initialX + dxPct, 0, 100 - drag.initialW));
        const nextY = round1(clamp(drag.initialY + dyPct, 0, 94));
        this.updateField(drag.target.key, { x: nextX, y: nextY });
      } else {
        const nextW = round1(
          clamp(drag.initialW + dxPct, 10, 100 - drag.initialX),
        );
        this.updateField(drag.target.key, { width: nextW });
      }
    } else if (drag.target.kind === 'signature') {
      if (drag.mode === 'move') {
        const nextX = round1(clamp(drag.initialX + dxPct, 0, 100 - drag.initialW));
        const nextY = round1(clamp(drag.initialY + dyPct, 0, 100 - drag.initialH));
        this.updateSignaturePlacement({ x: nextX, y: nextY });
      } else {
        const nextW = round1(clamp(drag.initialW + dxPct, 6, 55));
        const nextH = round1(clamp(drag.initialH + dyPct, 4, 40));
        this.updateSignaturePlacement({ width: nextW, height: nextH });
      }
    } else {
      if (drag.mode === 'move') {
        const nextX = round1(clamp(drag.initialX + dxPct, 0, 100 - drag.initialW));
        const nextY = round1(clamp(drag.initialY + dyPct, 0, 92));
        this.updateQrPlacement({ x: nextX, y: nextY });
      } else {
        const nextSize = round1(clamp(drag.initialW + dxPct, 5, 30));
        this.updateQrPlacement({ size: nextSize });
      }
    }
  }

  private onGlobalPointerUp(): void {
    this.activeDrag = null;
    window.removeEventListener('pointermove', this.boundPointerMove);
    window.removeEventListener('pointerup', this.boundPointerUp);
  }

  getSampleValue(key: CertificateFieldKey): string {
    const t = this.template();
    switch (key) {
      case 'attendeeName':
        return 'Juan Dela Cruz';
      case 'eventName':
        return t?.eventName || 'Technology and Innovation Expo 2026';
      case 'eventDate':
        return t?.eventDateText || 'December 15, 2026';
      case 'dateIssued':
        return new Intl.DateTimeFormat('en-US', {
          month: 'long',
          day: 'numeric',
          year: 'numeric',
        }).format(new Date());
      case 'certificateId':
        return 'CERT-2026-00001';
      case 'signatoryName':
        return this.signatoryName().trim() || 'Dr. Maria Santos';
      case 'signatoryPosition':
        return this.signatoryPosition().trim() || 'Event Director';
    }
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

  // ---- Step 4 & 5: Save, Preview PDF, Activate, Pause ----

  saveDraft(): void {
    const cfg = this.config();
    if (!cfg || this.saving()) return;

    this.saving.set(true);
    this.actionError.set('');
    this.actionSuccess.set('');

    this.certificateService
      .saveTemplate(this.eventId(), {
        signatoryName: this.signatoryName().trim(),
        signatoryPosition: this.signatoryPosition().trim(),
        backgroundPreviewUrl: this.template()?.backgroundPreviewUrl ?? undefined,
        config: cfg,
      })
      .subscribe({
        next: (updated) => {
          this.saving.set(false);
          this.applyTemplateResponse(updated);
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
        signatoryName: this.signatoryName().trim(),
        signatoryPosition: this.signatoryPosition().trim(),
        backgroundPreviewUrl: this.template()?.backgroundPreviewUrl ?? undefined,
        config: cfg,
      })
      .subscribe({
        next: (updated) => {
          this.activating.set(false);
          this.applyTemplateResponse(updated);
          this.currentStep.set(5);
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
        this.applyTemplateResponse(updated);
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
      // Save latest layout/styling first so the downloaded PDF matches what is on screen
      const saved = await firstValueFrom(
        this.certificateService.saveTemplate(this.eventId(), {
          signatoryName: this.signatoryName().trim(),
          signatoryPosition: this.signatoryPosition().trim(),
          backgroundPreviewUrl: this.template()?.backgroundPreviewUrl ?? undefined,
          config: cfg,
        }),
      );
      this.applyTemplateResponse(saved);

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

  setAlign(key: CertificateFieldKey, align: CertificateTextAlign): void {
    this.updateField(key, { align }, true);
  }
}
