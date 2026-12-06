import { HttpErrorResponse } from '@angular/common/http';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  signal,
  viewChildren,
} from '@angular/core';
import {
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
  type FormArray,
  type FormControl,
  type FormGroup,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { AuthLayoutComponent } from '../../../shared/components/auth-layout/auth-layout.component';
import { getErrorMessage } from '../../../shared/utils/http-error';

const OTP_LENGTH = 6;
const RESEND_COOLDOWN_SECONDS = 60;

type OtpForm = FormGroup<{ digits: FormArray<FormControl<string>> }>;

@Component({
  selector: 'app-verify-email',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    RouterLink,
    AuthLayoutComponent,
  ],
  templateUrl: './verify-email.component.html',
  styleUrl: './verify-email.component.scss',
})
export class VerifyEmailComponent implements AfterViewInit {
  private readonly formBuilder = inject(NonNullableFormBuilder);
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);
  private readonly otpInputs = viewChildren<ElementRef<HTMLInputElement>>('otpInput');
  private countdownId: ReturnType<typeof setInterval> | null = null;
  private shakeTimer: ReturnType<typeof setTimeout> | null = null;

  readonly email = signal(this.route.snapshot.queryParamMap.get('email')?.trim() ?? '');

  readonly digits = this.formBuilder.array(
    Array.from({ length: OTP_LENGTH }, () =>
      this.formBuilder.control('', {
        validators: [Validators.required, Validators.pattern(/^\d$/)],
      }),
    ),
  );

  readonly form: OtpForm = this.formBuilder.group({ digits: this.digits });
  readonly otpValue = signal('');
  readonly submitting = signal(false);
  readonly resending = signal(false);
  readonly resendIn = signal(RESEND_COOLDOWN_SECONDS);
  readonly serverError = signal<string | null>(null);
  readonly shake = signal(false);

  readonly canResend = computed(() => this.resendIn() === 0 && !this.resending());

  constructor() {
    if (!this.email()) {
      void this.router.navigate(['/auth/register']);
      return;
    }

    this.startCountdown();
    this.destroyRef.onDestroy(() => {
      this.stopCountdown();
      if (this.shakeTimer !== null) {
        clearTimeout(this.shakeTimer);
      }
    });
  }

  ngAfterViewInit(): void {
    this.focusInput(0);
  }

  onInput(index: number, event: Event): void {
    const input = event.target as HTMLInputElement;
    const value = input.value.replace(/\D/g, '').slice(-1);
    const control = this.digits.at(index);

    control.setValue(value);
    input.value = value;
    this.syncOtpValue();

    if (value && index < OTP_LENGTH - 1) {
      this.focusInput(index + 1);
    }

    if (this.otpValue().length === OTP_LENGTH) {
      this.submit();
    }
  }

  onKeydown(index: number, event: KeyboardEvent): void {
    if (event.key === 'Backspace' && !this.digits.at(index).value && index > 0) {
      event.preventDefault();
      this.digits.at(index - 1).setValue('');
      this.syncOtpValue();
      this.focusInput(index - 1);
      return;
    }

    if (event.key === 'ArrowLeft' && index > 0) {
      event.preventDefault();
      this.focusInput(index - 1);
    }

    if (event.key === 'ArrowRight' && index < OTP_LENGTH - 1) {
      event.preventDefault();
      this.focusInput(index + 1);
    }
  }

  onPaste(index: number, event: ClipboardEvent): void {
    event.preventDefault();

    const pasted = (event.clipboardData?.getData('text') ?? '')
      .replace(/\D/g, '')
      .slice(0, OTP_LENGTH);

    if (!pasted) {
      return;
    }

    const start = pasted.length === OTP_LENGTH ? 0 : index;

    for (let offset = 0; offset < pasted.length; offset += 1) {
      const targetIndex = start + offset;

      if (targetIndex >= OTP_LENGTH) {
        break;
      }

      this.digits.at(targetIndex).setValue(pasted[offset] ?? '');
    }

    this.syncOtpValue();
    this.focusInput(Math.min(start + pasted.length, OTP_LENGTH - 1));

    if (this.otpValue().length === OTP_LENGTH) {
      this.submit();
    }
  }

  submit(): void {
    if (this.submitting()) {
      return;
    }

    if (!this.email()) {
      void this.router.navigate(['/auth/register']);
      return;
    }

    if (this.otpValue().length !== OTP_LENGTH) {
      this.digits.markAllAsTouched();
      this.focusInput(0);
      this.triggerShake();
      return;
    }

    this.submitting.set(true);
    this.serverError.set(null);

    this.auth.verifyEmail({ email: this.email(), otp: this.otpValue() }).subscribe({
      next: () => {
        this.submitting.set(false);
        this.snackBar.open('Email verified. Welcome to DevPortal.', 'Dismiss', {
          duration: 4000,
        });
        void this.router.navigate(['/dashboard']);
      },
      error: (error: HttpErrorResponse) => {
        this.submitting.set(false);
        this.serverError.set(
          getErrorMessage(error, 'Unable to verify the code. Please try again.'),
        );

        if (error.status === 400) {
          this.clearDigits();
        }

        this.triggerShake();
      },
    });
  }

  resend(): void {
    if (!this.canResend()) {
      return;
    }

    if (!this.email()) {
      void this.router.navigate(['/auth/register']);
      return;
    }

    this.resending.set(true);
    this.serverError.set(null);

    this.auth.resendEmailVerification(this.email()).subscribe({
      next: () => {
        this.resending.set(false);
        this.clearDigits();
        this.startCountdown();
        this.focusInput(0);
        this.snackBar.open('A new verification code has been sent.', 'Dismiss', {
          duration: 5000,
        });
      },
      error: (error: HttpErrorResponse) => {
        this.resending.set(false);
        const message = getErrorMessage(
          error,
          'Unable to resend the verification code. Please try again.',
        );
        this.serverError.set(message);
        this.snackBar.open(message, 'Dismiss', { duration: 5000 });
        this.triggerShake();
      },
    });
  }

  private syncOtpValue(): void {
    this.otpValue.set(this.digits.controls.map((control) => control.value).join(''));
  }

  private clearDigits(): void {
    for (const control of this.digits.controls) {
      control.setValue('');
    }
    this.syncOtpValue();
  }

  private focusInput(index: number): void {
    const input = this.otpInputs()[index]?.nativeElement;

    input?.focus();
    input?.select();
  }

  private startCountdown(): void {
    this.stopCountdown();
    this.resendIn.set(RESEND_COOLDOWN_SECONDS);

    this.countdownId = setInterval(() => {
      this.resendIn.update((value) => Math.max(0, value - 1));

      if (this.resendIn() === 0) {
        this.stopCountdown();
      }
    }, 1000);
  }

  private stopCountdown(): void {
    if (this.countdownId !== null) {
      clearInterval(this.countdownId);
      this.countdownId = null;
    }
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
