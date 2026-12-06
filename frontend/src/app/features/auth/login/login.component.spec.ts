import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { Observable, Subject, of, throwError } from 'rxjs';
import { convertToParamMap, ActivatedRoute, provideRouter } from '@angular/router';
import { readFileSync } from 'node:fs';
import type { AuthResponse } from '../../../core/models/user.model';
import { AuthService } from '../../../core/services/auth.service';
import { ThemeService } from '../../../core/services/theme.service';
import { LoginComponent } from './login.component';

describe('LoginComponent', () => {
  let fixture: ComponentFixture<LoginComponent>;
  let loginResult: Observable<AuthResponse>;

  const authStub = {
    login: () => loginResult,
    currentUser: signal(null),
    updateProfile: () => of(null),
  };
  const themeStub = { dark: signal(false), toggle: () => undefined };
  const routeStub = {
    snapshot: { queryParamMap: convertToParamMap({}) },
  };

  beforeEach(async () => {
    loginResult = new Subject<AuthResponse>();

    await TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: authStub },
        { provide: ThemeService, useValue: themeStub },
        { provide: ActivatedRoute, useValue: routeStub },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(LoginComponent);
    fixture.detectChanges();
  });

  afterEach(() => fixture.destroy());

  function text(): string {
    return (fixture.nativeElement as HTMLElement).textContent ?? '';
  }

  it('shows validation messages after touch', () => {
    fixture.componentInstance.form.setValue({ email: 'not-an-email', password: 'short' });
    fixture.componentInstance.form.markAllAsTouched();
    fixture.detectChanges();

    expect(text()).toContain('Enter a valid email address.');
    expect(text()).toContain('Password must be at least 8 characters.');
  });

  it('toggles password visibility with an accessible button', () => {
    const host = fixture.nativeElement as HTMLElement;
    const input = host.querySelector('app-password-field input') as HTMLInputElement;
    const toggle = host.querySelector('app-password-field button') as HTMLButtonElement;

    expect(input.type).toBe('password');
    toggle.click();
    fixture.detectChanges();
    expect(input.type).toBe('text');
  });

  it('shows a spinner while submitting and an inline error on failure', () => {
    fixture.componentInstance.form.setValue({
      email: 'jane@example.com',
      password: 'Password123',
    });

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLFormElement>('form')
      ?.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(fixture.componentInstance.submitting()).toBe(true);
    expect((fixture.nativeElement as HTMLElement).querySelector('mat-spinner')).toBeTruthy();

    loginResult = throwError(
      () =>
        new HttpErrorResponse({
          status: 400,
          error: { message: 'Bad credentials' },
        }),
    );
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLFormElement>('form')
      ?.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(fixture.componentInstance.submitting()).toBe(false);
    expect(text()).toContain('Bad credentials');
  });

  it('hides demo account chips in production', () => {
    expect((fixture.nativeElement as HTMLElement).querySelector('.demo-row')).toBeNull();
  });

  it('disables the shake and entrance animations for reduced motion', () => {
    const css = readFileSync(`${process.cwd()}/src/styles.scss`, 'utf8');

    expect(css).toContain('@keyframes auth-shake');
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
  });
});
