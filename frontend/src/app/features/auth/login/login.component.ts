import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  ElementRef,
  inject,
  signal,
} from '@angular/core';
import {
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { environment } from '../../../../environments/environment';
import { AuthService } from '../../../core/services/auth.service';
import { TwoFactorStateService } from '../../../core/services/two-factor-state.service';
import { AuthLayoutComponent } from '../../../shared/components/auth-layout/auth-layout.component';
import { PasswordFieldComponent } from '../../../shared/components/password-field/password-field.component';
import { getErrorMessage } from '../../../shared/utils/http-error';
import type { DemoAccount } from './demo-accounts.dev';

@Component({
  selector: 'app-login',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatIconModule,
    MatProgressSpinnerModule,
    RouterLink,
    AuthLayoutComponent,
    PasswordFieldComponent,
  ],
  templateUrl: './login.component.html',
  styleUrl: './login.component.scss',
})
export class LoginComponent {
  private readonly formBuilder = inject(NonNullableFormBuilder);
  private readonly auth = inject(AuthService);
  private readonly twoFactorState = inject(TwoFactorStateService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private shakeTimer: ReturnType<typeof setTimeout> | null = null;

  readonly environment = environment;
  readonly form = this.formBuilder.group({
    email: this.formBuilder.control('', [Validators.required, Validators.email]),
    password: this.formBuilder.control('', [Validators.required, Validators.minLength(8)]),
  });

  readonly submitting = signal(false);
  readonly serverError = signal<string | null>(null);
  readonly shake = signal(false);
  readonly demoAccounts = signal<readonly DemoAccount[]>([]);

  readonly emailError = (): string => {
    const control = this.form.controls.email;
    if (!control.touched) {
      return '';
    }
    if (control.hasError('required')) {
      return 'Email address is required.';
    }

    return control.hasError('email') ? 'Enter a valid email address.' : '';
  };

  readonly passwordError = (): string => {
    const control = this.form.controls.password;
    if (!control.touched) {
      return '';
    }
    if (control.hasError('required')) {
      return 'Password is required.';
    }

    return control.hasError('minlength') ? 'Password must be at least 8 characters.' : '';
  };

  constructor() {
    if (!environment.production) {
      void import('./demo-accounts.dev').then((module) => this.demoAccounts.set(module.DEMO_ACCOUNTS));
    }
  }

  fillDemo(account: DemoAccount): void {
    this.form.setValue({ email: account.email, password: account.password });
    this.form.markAsDirty();
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.focusFirstInvalid();
      this.triggerShake();
      return;
    }

    this.submitting.set(true);
    this.serverError.set(null);

    this.auth.login(this.form.getRawValue()).subscribe({
      next: (result) => {
        this.submitting.set(false);
        const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl');
        const destination = returnUrl && returnUrl.startsWith('/') ? returnUrl : '/dashboard';

        if ('twoFactorRequired' in result) {
          this.twoFactorState.start({
            challengeToken: result.challengeToken,
            email: result.email,
            expiresInSeconds: result.expiresInSeconds,
            returnUrl: destination,
          });
          this.router.navigate(['/auth/two-factor']);
          return;
        }

        this.router.navigateByUrl(destination);
      },
      error: (error: HttpErrorResponse) => {
        this.submitting.set(false);
        const message = getErrorMessage(error, 'Unable to sign in. Please try again.');

        if (error.status === 403 && message.toLowerCase().includes('verify your email')) {
          void this.router.navigate(['/auth/verify-email'], {
            queryParams: { email: this.form.controls.email.value },
          });
          return;
        }

        this.serverError.set(message);
        this.triggerShake();
      },
    });
  }

  private focusFirstInvalid(): void {
    const invalid = this.host.nativeElement.querySelector<HTMLElement>('input.ng-invalid');
    invalid?.focus();
  }

  private triggerShake(): void {
    if (this.shakeTimer !== null) {
      clearTimeout(this.shakeTimer);
    }
    this.shake.set(false);
    setTimeout(() => this.shake.set(true), 0);
    this.shakeTimer = setTimeout(() => {
      this.shake.set(false);
      this.shakeTimer = null;
    }, 320);
  }
}
