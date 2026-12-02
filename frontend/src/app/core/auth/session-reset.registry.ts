import { Injectable } from '@angular/core';

/**
 * Lightweight hook registry so root-scoped data services can reset their
 * in-memory state on sign-out or account switch without circular DI with AuthService.
 */
@Injectable({ providedIn: 'root' })
export class SessionResetRegistry {
  private readonly callbacks = new Set<() => void>();

  register(callback: () => void): void {
    this.callbacks.add(callback);
  }

  resetAll(): void {
    for (const callback of this.callbacks) {
      try {
        callback();
      } catch {
        // Keep resetting remaining stores even if one callback throws.
      }
    }
  }
}
