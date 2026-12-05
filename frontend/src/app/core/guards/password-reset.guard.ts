import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { PasswordResetStateService } from '../services/password-reset-state.service';

export const passwordResetEmailGuard: CanActivateFn = () => {
  const state = inject(PasswordResetStateService);
  const router = inject(Router);

  if (state.email()) {
    return true;
  }

  return router.createUrlTree(['/auth/forgot-password']);
};

export const passwordResetTokenGuard: CanActivateFn = () => {
  const state = inject(PasswordResetStateService);
  const router = inject(Router);

  if (state.resetToken()) {
    return true;
  }

  return state.email()
    ? router.createUrlTree(['/auth/verify-otp'])
    : router.createUrlTree(['/auth/forgot-password']);
};
