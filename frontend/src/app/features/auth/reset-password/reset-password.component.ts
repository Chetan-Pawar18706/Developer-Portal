import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import {
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
  type AbstractControl,
  type ValidationErrors,
  type ValidatorFn,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { PasswordResetStateService } from '../../../core/services/password-reset-state.service';
import { AuthLayoutComponent } from '../../../shared/components/auth-layout/auth-layout.component';
import { PasswordFieldComponent } from '../../../shared/components/password-field/password-field.component';
import { PasswordStrengthComponent } from '../../../shared/components/password-strength/password-strength.component';
import { getErrorMessage } from '../../../shared/utils/http-error';

const passwordsMatch: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
  const password = control.get('password')?.value as string | undefined;
  const confirmation = control.get('confirmPassword')?.value as string | undefined;

  return password === confirmation ? null : { passwordsMismatch: true };
};

@Component({
  selector: 'app-reset-password',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    RouterLink,
    AuthLayoutComponent,
    PasswordFieldComponent,
    PasswordStrengthComponent,
  ],
  templateUrl: './reset-password.component.html',
  styleUrl: './reset-password.component.scss',
})
export class ResetPasswordComponent {
  private readonly formBuilder = inject(NonNullableFormBuilder);
  private readonly auth = inject(AuthService);
  private readonly resetState = inject(PasswordResetStateService);
  private readonly router = inject(Router);
  private readonly snackBar = inject(MatSnackBar);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private shakeTimer: ReturnType<typeof setTimeout> | null = null;

  readonly email = this.resetState.email;
  readonly resetToken = this.resetState.resetToken;
  readonly form = this.formBuilder.group(
    {
      password: this.formBuilder.control('', [Validators.required, Validators.minLength(8)]),
      confirmPassword: this.formBuilder.control('', [Validators.required]),
    },
    { validators: passwordsMatch },
  );

  readonly submitting = signal(false);
  readonly serverError = signal<string | null>(null);
  readonly shake = signal(false);

  readonly passwordError = computed(() => {
    const control = this.form.controls.password;
    if (!control.touched) {
      return '';
    }
    if (control.hasError('required')) {
      return 'Password is required.';
    }

    return control.hasError('minlength') ? 'Password must be at least 8 characters.' : '';
  });

  readonly confirmError = computed(() => {
    const control = this.form.controls.confirmPassword;
    if (!control.touched) {
      return '';
    }
    if (control.hasError('required')) {
      return 'Please confirm your password.';
    }

    return this.form.hasError('passwordsMismatch') ? 'Passwords do not match.' : '';
  });

  readonly confirmMatch = computed(() => {
    const value = this.form.controls.confirmPassword.value;

    return value.length > 0 && !this.form.hasError('passwordsMismatch');
  });

  submit(): void {
    const resetToken = this.resetToken();

    if (!resetToken) {
      this.router.navigate(['/auth/forgot-password']);
      return;
    }

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.focusFirstInvalid();
      this.triggerShake();
      return;
    }

    this.submitting.set(true);
    this.serverError.set(null);

    this.auth.resetPassword(resetToken, this.form.getRawValue().password).subscribe({
      next: () => {
        this.submitting.set(false);
        this.resetState.clear();
        this.snackBar.open('Password updated. You can now sign in.', 'Dismiss', {
          duration: 5000,
        });
        this.router.navigate(['/auth/login']);
      },
      error: (error: HttpErrorResponse) => {
        this.submitting.set(false);

        if (error.status === 401) {
          this.resetState.clear();
          this.snackBar.open(
            'Your reset session expired. Request a new verification code.',
            'Dismiss',
            { duration: 6000 },
          );
          return;
        }

        this.serverError.set(
          getErrorMessage(error, 'Unable to reset the password. Request a new code.'),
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
