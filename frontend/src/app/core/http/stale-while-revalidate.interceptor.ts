import { HttpEvent, HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, concat, of, tap } from 'rxjs';
import { SessionResetRegistry } from '../auth/session-reset.registry';

/**
 * Read-only organizer workspace data that tabs refetch every time they open.
 * Editor-backed reads (certificate template, event settings) are left out so a
 * late refresh can't overwrite edits in progress.
 */
const CACHEABLE = /\/events\/[^/?]+\/(checkpoints|staff|registrants|progress|live-overview|scans)(\?|$)/;

/** Last response per user + URL, cleared on sign-out / account switch. */
@Injectable({ providedIn: 'root' })
export class TabDataCache {
  // shortcut: unbounded, but keys are per event tab view (a few dozen per session); add LRU if that grows.
  readonly responses = new Map<string, HttpResponse<unknown>>();

  constructor() {
    inject(SessionResetRegistry).register(() => this.responses.clear());
  }
}

/**
 * Stale-while-revalidate for workspace tabs: a GET we've answered before emits
 * the cached response at once, then the fresh one when it arrives. Subscribers
 * see two `next` calls; `complete` fires after the fresh response.
 */
export const staleWhileRevalidateInterceptor: HttpInterceptorFn = (req, next) => {
  if (req.method !== 'GET' || !CACHEABLE.test(req.urlWithParams)) return next(req);

  const cache = inject(TabDataCache).responses;
  // The token is part of the key so one account never sees another's data.
  const key = `${req.headers.get('Authorization') ?? ''} ${req.urlWithParams}`;
  const fresh = next(req).pipe(
    tap((event) => {
      if (event instanceof HttpResponse && event.ok) cache.set(key, event);
    }),
  );

  const hit = cache.get(key);
  return hit ? concat(of(hit.clone()) as Observable<HttpEvent<unknown>>, fresh) : fresh;
};
