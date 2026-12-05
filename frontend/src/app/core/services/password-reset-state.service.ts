import { Injectable, signal } from '@angular/core';

/**
 * Keeps the password-reset hand-off in memory only. The email and short-lived
 * reset token are intentionally never written to the URL or localStorage.
 */
@Injectable({ providedIn: 'root' })
export class PasswordResetStateService {
  private readonly emailSignal = signal<string | null>(null);
  private readonly resetTokenSignal = signal<string | null>(null);

  readonly email = this.emailSignal.asReadonly();
  readonly resetToken = this.resetTokenSignal.asReadonly();

  setEmail(email: string): void {
    this.emailSignal.set(email.trim().toLowerCase());
    this.resetTokenSignal.set(null);
  }

  setResetToken(token: string): void {
    this.resetTokenSignal.set(token);
  }

  clear(): void {
    this.emailSignal.set(null);
    this.resetTokenSignal.set(null);
  }
}
