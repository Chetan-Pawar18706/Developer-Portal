import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar } from '@angular/material/snack-bar';
import type {
  BackupCodesResponse,
  TwoFactorSetupResponse,
  TwoFactorStatus,
} from '../../../core/models/user.model';
import { AuthService } from '../../../core/services/auth.service';
import { PasswordFieldComponent } from '../../../shared/components/password-field/password-field.component';
import { getErrorMessage } from '../../../shared/utils/http-error';

type ActionMode = 'idle' | 'disable' | 'regenerate';

@Component({
  selector: 'app-security',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressBarModule,
    MatProgressSpinnerModule,
    PasswordFieldComponent,
  ],
  templateUrl: './security.component.html',
  styleUrl: './security.component.scss',
})
export class SecurityComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly snackBar = inject(MatSnackBar);

  readonly loading = signal(true);
  readonly status = signal<TwoFactorStatus | null>(null);
  readonly pageError = signal<string | null>(null);

  readonly setup = signal<TwoFactorSetupResponse | null>(null);
  readonly setupLoading = signal(false);
  readonly enabling = signal(false);
  readonly setupCode = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.pattern(/^\d{6}$/)],
  });

  readonly backupCodes = signal<string[]>([]);

  readonly actionMode = signal<ActionMode>('idle');
  readonly actionSubmitting = signal(false);
  readonly actionError = signal<string | null>(null);
  readonly credentialsForm = new FormGroup({
    password: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    code: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(6), Validators.maxLength(32)],
    }),
  });

  readonly enabled = computed(() => this.status()?.enabled ?? false);
  readonly backupCodesRemaining = computed(() => this.status()?.backupCodesRemaining ?? 0);

  readonly setupCodeError = computed(() => {
    if (!this.setupCode.touched) {
      return '';
    }

    if (this.setupCode.hasError('required')) {
      return 'Enter the code from your authenticator app.';
    }

    return this.setupCode.hasError('pattern') ? 'Enter the 6-digit code.' : '';
  });

  ngOnInit(): void {
    this.loadStatus();
  }

  loadStatus(): void {
    this.loading.set(true);
    this.pageError.set(null);

    this.auth.getTwoFactorStatus().subscribe({
      next: (status) => {
        this.status.set(status);
        this.loading.set(false);

        if (status.setupPending && !this.setup()) {
          this.beginSetup();
        }
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.pageError.set(
          getErrorMessage(error, 'Unable to load your security settings.'),
        );
      },
    });
  }

  beginSetup(reset = false): void {
    this.setupLoading.set(true);
    this.pageError.set(null);

    this.auth.setupTwoFactor(reset).subscribe({
      next: (setup) => {
        this.setup.set(setup);
        this.setupCode.reset();
        this.setupLoading.set(false);
      },
      error: (error: unknown) => {
        this.setupLoading.set(false);
        this.pageError.set(
          getErrorMessage(error, 'Unable to start two-factor setup.'),
        );
      },
    });
  }

  cancelSetup(): void {
    this.setup.set(null);
    this.setupCode.reset();
    this.pageError.set(null);
  }

  enableTwoFactor(): void {
    if (this.setupCode.invalid) {
      this.setupCode.markAsTouched();
      return;
    }

    this.enabling.set(true);
    this.pageError.set(null);

    this.auth.enableTwoFactor(this.setupCode.value.trim()).subscribe({
      next: (result) => {
        this.enabling.set(false);
        this.backupCodes.set(result.backupCodes);
        this.setup.set(null);
        this.setupCode.reset();
        this.snackBar.open('Two-factor authentication enabled.', 'Dismiss', {
          duration: 5000,
        });
        this.loadStatus();
      },
      error: (error: unknown) => {
        this.enabling.set(false);
        this.pageError.set(
          getErrorMessage(error, 'Unable to enable two-factor authentication.'),
        );
      },
    });
  }

  startAction(mode: Exclude<ActionMode, 'idle'>): void {
    this.actionMode.set(mode);
    this.actionError.set(null);
    this.credentialsForm.reset();
  }

  cancelAction(): void {
    this.actionMode.set('idle');
    this.actionError.set(null);
    this.credentialsForm.reset();
  }

  submitAction(): void {
    if (this.credentialsForm.invalid) {
      this.credentialsForm.markAllAsTouched();
      return;
    }

    const mode = this.actionMode();

    if (mode === 'idle') {
      return;
    }

    const { password, code } = this.credentialsForm.getRawValue();
    this.actionSubmitting.set(true);
    this.actionError.set(null);

    if (mode === 'disable') {
      this.auth.disableTwoFactor(password, code).subscribe({
        next: () => {
          this.finishAction();
          this.backupCodes.set([]);
          this.snackBar.open('Two-factor authentication disabled.', 'Dismiss', {
            duration: 5000,
          });
          this.loadStatus();
        },
        error: (error: unknown) => this.handleActionError(error),
      });
      return;
    }

    this.auth.regenerateBackupCodes(password, code).subscribe({
      next: (result: BackupCodesResponse) => {
        this.finishAction();
        this.backupCodes.set(result.backupCodes);
        this.snackBar.open('New backup codes generated.', 'Dismiss', {
          duration: 5000,
        });
        this.loadStatus();
      },
      error: (error: unknown) => this.handleActionError(error),
    });
  }

  async copyBackupCodes(): Promise<void> {
    const text = this.backupCodes().join('\n');

    try {
      await navigator.clipboard.writeText(text);
      this.snackBar.open('Backup codes copied.', 'Dismiss', { duration: 4000 });
    } catch {
      this.snackBar.open('Unable to copy. Select and copy the codes manually.', 'Dismiss', {
        duration: 5000,
      });
    }
  }

  downloadBackupCodes(): void {
    const text = [
      'DevPortal backup codes',
      '',
      ...this.backupCodes(),
      '',
      'Each code can be used once. Store this file somewhere safe.',
    ].join('\n');
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');

    link.href = url;
    link.download = 'devportal-backup-codes.txt';
    link.click();
    URL.revokeObjectURL(url);
  }

  dismissBackupCodes(): void {
    this.backupCodes.set([]);
  }

  private finishAction(): void {
    this.actionSubmitting.set(false);
    this.actionMode.set('idle');
    this.actionError.set(null);
    this.credentialsForm.reset();
  }

  private handleActionError(error: unknown): void {
    this.actionSubmitting.set(false);
    this.actionError.set(
      getErrorMessage(error, 'Unable to update two-factor authentication.'),
    );
  }
}
