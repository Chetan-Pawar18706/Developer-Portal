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
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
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
  selector: 'app-register',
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
    PasswordFieldComponent,
    PasswordStrengthComponent,
  ],
  templateUrl: './register.component.html',
  styleUrl: './register.component.scss',
})
export class RegisterComponent {
  private readonly formBuilder = inject(NonNullableFormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private shakeTimer: ReturnType<typeof setTimeout> | null = null;

  readonly form = this.formBuilder.group(
    {
      name: this.formBuilder.control('', [
        Validators.required,
        Validators.minLength(2),
        Validators.maxLength(80),
      ]),
      email: this.formBuilder.control('', [Validators.required, Validators.email]),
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
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.focusFirstInvalid();
      this.triggerShake();
      return;
    }

    this.submitting.set(true);
    this.serverError.set(null);

    const { name, email, password } = this.form.getRawValue();

    this.auth.register({ name, email, password }).subscribe({
      next: () => {
        this.submitting.set(false);
        this.router.navigate(['/dashboard']);
      },
      error: (error: HttpErrorResponse) => {
        this.submitting.set(false);
        this.serverError.set(
          getErrorMessage(error, 'Unable to create your account. Please try again.'),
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
