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
  viewChild,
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
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { TwoFactorStateService } from '../../../core/services/two-factor-state.service';
import { AuthLayoutComponent } from '../../../shared/components/auth-layout/auth-layout.component';
import { getErrorMessage } from '../../../shared/utils/http-error';

const OTP_LENGTH = 6;

type OtpForm = FormGroup<{ digits: FormArray<FormControl<string>> }>;

@Component({
  selector: 'app-two-factor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    RouterLink,
    AuthLayoutComponent,
  ],
  templateUrl: './two-factor.component.html',
  styleUrl: './two-factor.component.scss',
})
export class TwoFactorComponent implements AfterViewInit {
  private readonly formBuilder = inject(NonNullableFormBuilder);
  private readonly auth = inject(AuthService);
  private readonly state = inject(TwoFactorStateService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly otpInputs = viewChildren<ElementRef<HTMLInputElement>>('otpInput');
  private readonly backupInput = viewChild<ElementRef<HTMLInputElement>>('backupInput');
  private countdownId: ReturnType<typeof setInterval> | null = null;
  private shakeTimer: ReturnType<typeof setTimeout> | null = null;

  readonly email = this.state.email;
  readonly returnUrl = this.state.returnUrl;

  readonly digits = this.formBuilder.array(
    Array.from({ length: OTP_LENGTH }, () =>
      this.formBuilder.control('', {
        validators: [Validators.required, Validators.pattern(/^\d$/)],
      }),
    ),
  );

  readonly form: OtpForm = this.formBuilder.group({ digits: this.digits });
  readonly backupCode = this.formBuilder.control('', {
    validators: [Validators.required, Validators.minLength(6)],
  });

  readonly otpValue = signal('');
  readonly mode = signal<'totp' | 'backup_code'>('totp');
  readonly submitting = signal(false);
  readonly serverError = signal<string | null>(null);
  readonly shake = signal(false);
  readonly expiresIn = signal(0);
  readonly expired = computed(() => this.expiresIn() <= 0);

  constructor() {
    if (!this.state.challengeToken()) {
      this.router.navigate(['/auth/login']);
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

  useMode(mode: 'totp' | 'backup_code'): void {
    this.mode.set(mode);
    this.serverError.set(null);
    this.triggerShake();

    if (mode === 'backup_code') {
      setTimeout(() => this.backupInput()?.nativeElement.focus(), 0);
    } else {
      setTimeout(() => this.focusInput(0), 0);
    }
  }

  submit(): void {
    if (this.submitting()) {
      return;
    }

    const challengeToken = this.state.challengeToken();

    if (!challengeToken) {
      this.router.navigate(['/auth/login']);
      return;
    }

    if (this.state.isExpired()) {
      this.expiresIn.set(0);
      this.serverError.set('This two-factor session has expired. Sign in again.');
      return;
    }

    const code = this.mode() === 'totp' ? this.otpValue() : this.backupCode.value.trim();

    if (!code || (this.mode() === 'totp' && code.length !== OTP_LENGTH)) {
      if (this.mode() === 'totp') {
        this.digits.markAllAsTouched();
        this.focusInput(0);
      } else {
        this.backupCode.markAsTouched();
      }

      this.triggerShake();
      return;
    }

    this.submitting.set(true);
    this.serverError.set(null);

    this.auth
      .verifyTwoFactor({
        challengeToken,
        code,
        method: this.mode(),
      })
      .subscribe({
        next: () => {
          this.submitting.set(false);
          const destination =
            this.returnUrl()?.startsWith('/') === true ? this.returnUrl()! : '/dashboard';
          this.state.clear();
          this.router.navigateByUrl(destination);
        },
        error: (error: HttpErrorResponse) => {
          this.submitting.set(false);
          this.serverError.set(
            getErrorMessage(error, 'Unable to verify the code. Please try again.'),
          );
          this.clearCode();

          if (error.status === 401) {
            this.state.clear();
          }

          this.triggerShake();
        },
      });
  }

  private syncOtpValue(): void {
    this.otpValue.set(this.digits.controls.map((control) => control.value).join(''));
  }

  private clearCode(): void {
    for (const control of this.digits.controls) {
      control.setValue('');
    }
    this.backupCode.setValue('');
    this.syncOtpValue();
  }

  private focusInput(index: number): void {
    const input = this.otpInputs()[index]?.nativeElement;

    input?.focus();
    input?.select();
  }

  private startCountdown(): void {
    this.stopCountdown();

    const update = (): void => {
      const expiresAt = this.state.expiresAt();
      const remaining =
        expiresAt === null ? 0 : Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));

      this.expiresIn.set(remaining);

      if (remaining === 0) {
        this.stopCountdown();
      }
    };

    update();
    this.countdownId = setInterval(update, 1000);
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
