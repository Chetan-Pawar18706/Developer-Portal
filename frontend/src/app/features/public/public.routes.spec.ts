import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthService } from '../../core/services/auth.service';
import { PUBLIC_ROUTES } from './public.routes';

describe('public routes', () => {
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      providers: [
        provideRouter(PUBLIC_ROUTES),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('renders /about without an authenticated session', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/about');

    expect(harness.routeNativeElement?.textContent).toContain('About DevPortal');
    expect(harness.routeNativeElement?.querySelector('#public-main')).not.toBeNull();
    expect(TestBed.inject(AuthService).isLoggedIn()).toBe(false);
  });

  it('renders /contact without an authenticated session', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/contact');

    expect(harness.routeNativeElement?.querySelector('form')).not.toBeNull();
    expect(harness.routeNativeElement?.textContent).toContain('chetanpawar8125@gmail.com');
    expect(TestBed.inject(AuthService).isLoggedIn()).toBe(false);
  });

  it('does not attach auth guards to the public routes', () => {
    for (const path of ['about', 'contact']) {
      const route = PUBLIC_ROUTES.find((candidate) => candidate.path === path);
      expect(route).toBeDefined();
      expect(route?.canActivate).toBeUndefined();
      expect(route?.canMatch).toBeUndefined();
    }
  });
});
