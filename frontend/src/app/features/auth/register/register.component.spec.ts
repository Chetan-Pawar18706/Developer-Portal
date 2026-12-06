import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { ThemeService } from '../../../core/services/theme.service';
import { RegisterComponent } from './register.component';

describe('RegisterComponent', () => {
  let fixture: ComponentFixture<RegisterComponent>;

  const authStub = {
    register: () =>
      of({ email: 'jane@example.com', verificationRequired: true as const, expiresInSeconds: 600 }),
    currentUser: signal(null),
    updateProfile: () => of(null),
  };
  const themeStub = { dark: signal(false), toggle: () => undefined };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RegisterComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: authStub },
        { provide: ThemeService, useValue: themeStub },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(RegisterComponent);
    fixture.detectChanges();
  });

  afterEach(() => fixture.destroy());

  it('shows required and mismatch messages after touch', () => {
    fixture.componentInstance.form.setValue({
      name: '',
      email: 'bad',
      password: 'Password123',
      confirmPassword: 'Different123',
    });
    fixture.componentInstance.form.markAllAsTouched();
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Full name is required.');
    expect(text).toContain('Enter a valid email address.');
    expect(text).toContain('Passwords do not match.');
  });

  it('updates the strength meter and confirm indicator', () => {
    fixture.componentInstance.form.patchValue({
      password: 'LongerPassw0rd!',
      confirmPassword: 'LongerPassw0rd!',
    });
    fixture.detectChanges();

    const meter = (fixture.nativeElement as HTMLElement).querySelector('[role="meter"]') as HTMLElement;
    expect(meter.getAttribute('aria-valuetext')).toBe('Strong');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Passwords match');
  });

  it('does not render a role selector that the form does not support', () => {
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('select[formControlName="role"]')).toBeNull();
    expect(host.querySelector('mat-select[formControlName="role"]')).toBeNull();
  });
});
