import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { authInterceptor } from './auth.interceptor';
import { AuthService } from './auth.service';

describe('authInterceptor', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;
  let authMock: {
    token: ReturnType<typeof vi.fn>;
    isAuthenticated: ReturnType<typeof vi.fn>;
    logout: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    authMock = {
      token: vi.fn().mockReturnValue('jwt-token'),
      isAuthenticated: vi.fn().mockReturnValue(true),
      logout: vi.fn(),
    };

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: authMock },
      ],
    });

    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('attaches Bearer token when Authorization header is absent', () => {
    http.get('/api/v1/checkpoints/my').subscribe();

    const req = httpMock.expectOne('/api/v1/checkpoints/my');
    expect(req.request.headers.get('Authorization')).toBe('Bearer jwt-token');
    req.flush({ success: true, data: [] });
  });

  it('logs out and redirects to /login on 401 from protected endpoints', () => {
    let status: number | undefined;
    http.get('/api/v1/checkpoints/my').subscribe({
      error: (err) => {
        status = err.status;
      },
    });

    const req = httpMock.expectOne('/api/v1/checkpoints/my');
    req.flush({ message: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });

    expect(status).toBe(401);
    expect(authMock.logout).toHaveBeenCalledWith('/login');
  });

  it('does not log out on 401 from credential endpoints', () => {
    for (const url of ['/api/v1/auth/login', '/api/v1/auth/register', '/api/v1/auth/change-password']) {
      http.post(url, {}).subscribe({ error: () => undefined });
      const req = httpMock.expectOne(url);
      req.flush({ message: 'Invalid credentials' }, { status: 401, statusText: 'Unauthorized' });
    }

    expect(authMock.logout).not.toHaveBeenCalled();
  });
});
