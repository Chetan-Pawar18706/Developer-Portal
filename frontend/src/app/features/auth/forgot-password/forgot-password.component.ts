import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { PasswordResetStateService } from '../../../core/services/password-reset-state.service';
import { AuthLayoutComponent } from '../../../shared/components/auth-layout/auth-layout.component';
import { getErrorMessage } from '../../../shared/utils/http-error';

@Component({
  selector: 'app-forgot-password',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatIconModule,
    MatProgressSpinnerModule,
    RouterLink,
    AuthLayoutComponent,
  ],
  templateUrl: './forgot-password.component.html',
  styleUrl: './forgot-password.component.scss',
})
export class ForgotPasswordComponent {
  private readonly formBuilder = inject(NonNullableFormBuilder);
  private readonly auth = inject(AuthService);
  private readonly resetState = inject(PasswordResetStateService);
  private readonly router = inject(Router);
  private readonly snackBar = inject(MatSnackBar);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private shakeTimer: ReturnType<typeof setTimeout> | null = null;

  readonly form = this.formBuilder.group({
    email: this.formBuilder.control('', [Validators.required, Validators.email]),
  });

  readonly submitting = signal(false);
  readonly serverError = signal<string | null>(null);
  readonly shake = signal(false);

  readonly emailError = computed(() => {
    const control = this.form.controls.email;
    if (!control.touched) {
      return '';
    }
    if (control.hasError('required')) {
      return 'Email address is required.';
    }

    return control.hasError('email') ? 'Enter a valid email address.' : '';
  });

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.focusFirstInvalid();
      this.triggerShake();
      return;
    }

    const { email } = this.form.getRawValue();
    this.submitting.set(true);
    this.serverError.set(null);

    this.auth.sendOtp(email).subscribe({
      next: () => {
        this.submitting.set(false);
        this.resetState.setEmail(email);
        this.snackBar.open('Verification code sent. Check your inbox.', 'Dismiss', {
          duration: 5000,
        });
        this.router.navigate(['/auth/verify-otp']);
      },
      error: (error: HttpErrorResponse) => {
        this.submitting.set(false);
        this.serverError.set(
          getErrorMessage(error, 'Unable to send the verification code. Please try again.'),
        );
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
