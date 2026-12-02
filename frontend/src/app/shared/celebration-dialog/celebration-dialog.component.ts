import { Component, HostListener, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

/** Trophy + confetti dialog shown when an attendee's certificate is ready. */
@Component({
  selector: 'app-celebration-dialog',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './celebration-dialog.component.html',
  styleUrl: './celebration-dialog.component.scss',
})
export class CelebrationDialogComponent {
  readonly eventName = input.required<string>();
  readonly dismissed = output<void>();

  readonly confettiPieces = Array.from({ length: 30 }, (_, i) => ({
    left: (i * 37) % 100,
    delay: (i % 8) * 0.1,
    duration: 2.2 + (i % 5) * 0.35,
    color: ['#0d5c46', '#10b981', '#34d399', '#fbbf24', '#f59e0b'][i % 5],
    rotate: (i * 47) % 360,
  }));

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.dismissed.emit();
  }
}