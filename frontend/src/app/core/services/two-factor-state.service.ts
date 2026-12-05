import { Injectable, signal } from '@angular/core';

export interface TwoFactorChallengeState {
  challengeToken: string;
  email: string;
  expiresInSeconds: number;
  returnUrl: string | null;
}

/**
 * Keeps the short-lived 2FA login challenge in memory only. The challenge
 * token is never written to the URL or localStorage.
 */
@Injectable({ providedIn: 'root' })
export class TwoFactorStateService {
  private readonly challengeTokenSignal = signal<string | null>(null);
  private readonly emailSignal = signal<string | null>(null);
  private readonly returnUrlSignal = signal<string | null>(null);
  private readonly expiresAtSignal = signal<number | null>(null);

  readonly challengeToken = this.challengeTokenSignal.asReadonly();
  readonly email = this.emailSignal.asReadonly();
  readonly returnUrl = this.returnUrlSignal.asReadonly();
  readonly expiresAt = this.expiresAtSignal.asReadonly();

  start(state: TwoFactorChallengeState): void {
    this.challengeTokenSignal.set(state.challengeToken);
    this.emailSignal.set(state.email);
    this.returnUrlSignal.set(state.returnUrl);
    this.expiresAtSignal.set(Date.now() + state.expiresInSeconds * 1000);
  }

  isExpired(): boolean {
    const expiresAt = this.expiresAtSignal();

    return expiresAt !== null && expiresAt <= Date.now();
  }

  clear(): void {
    this.challengeTokenSignal.set(null);
    this.emailSignal.set(null);
    this.returnUrlSignal.set(null);
    this.expiresAtSignal.set(null);
  }
}
