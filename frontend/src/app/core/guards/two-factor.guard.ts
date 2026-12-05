import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { TwoFactorStateService } from '../services/two-factor-state.service';

export const twoFactorGuard: CanActivateFn = () => {
  const state = inject(TwoFactorStateService);
  const router = inject(Router);

  if (state.challengeToken() && !state.isExpired()) {
    return true;
  }

  state.clear();
  return router.createUrlTree(['/auth/login']);
};
