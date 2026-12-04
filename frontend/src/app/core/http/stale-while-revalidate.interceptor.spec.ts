import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { SessionResetRegistry } from '../auth/session-reset.registry';
import { staleWhileRevalidateInterceptor } from './stale-while-revalidate.interceptor';

describe('staleWhileRevalidateInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;
  const url = '/api/v1/events/evt-1/checkpoints';
  const get = (headers: Record<string, string> = { Authorization: 'Bearer a' }) => {
    const seen: unknown[] = [];
    let done = false;
    http.get(url, { headers }).subscribe({ next: (v) => seen.push(v), complete: () => (done = true) });
    return { seen, done: () => done };
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([staleWhileRevalidateInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
  });

  it('replays the last response instantly, then delivers the fresh one', () => {
    get();
    backend.expectOne(url).flush(['old']);

    const second = get();
    expect(second.seen).toEqual([['old']]); // cached, before the network answers
    expect(second.done()).toBe(false);
    backend.expectOne(url).flush(['new']);
    expect(second.seen).toEqual([['old'], ['new']]);
    expect(second.done()).toBe(true);
  });

  it('never shares cached data across accounts or past sign-out', () => {
    get();
    backend.expectOne(url).flush(['mine']);

    expect(get({ Authorization: 'Bearer b' }).seen).toEqual([]);
    backend.expectOne(url).flush([]);

    TestBed.inject(SessionResetRegistry).resetAll();
    expect(get().seen).toEqual([]);
    backend.expectOne(url).flush([]);
  });

  it('leaves non-workspace and editor reads alone', () => {
    http.get('/api/v1/events/evt-1/certificate-template').subscribe();
    backend.expectOne('/api/v1/events/evt-1/certificate-template').flush({});
    const seen: unknown[] = [];
    http.get('/api/v1/events/evt-1/certificate-template').subscribe((v) => seen.push(v));
    expect(seen).toEqual([]);
    backend.expectOne('/api/v1/events/evt-1/certificate-template').flush({});
  });
});
