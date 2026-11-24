import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

const SEGMENTS = [1, 2, 3, 4] as const;

@Component({
  selector: 'app-password-strength',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './password-strength.component.html',
  styleUrl: './password-strength.component.scss',
})
export class PasswordStrengthComponent {
  readonly password = input('');
  readonly segments = SEGMENTS;

  readonly score = computed(() => {
    const value = this.password();

    if (!value) {
      return 0;
    }

    let score = 0;
    if (value.length >= 8) {
      score += 1;
    }
    if (value.length >= 12) {
      score += 1;
    }
    if (/[a-z]/.test(value) && /[A-Z]/.test(value)) {
      score += 1;
    }
    if (/\d/.test(value) || /[^A-Za-z0-9]/.test(value)) {
      score += 1;
    }

    return score;
  });

  readonly label = computed(() => {
    if (!this.password()) {
      return 'Add a password';
    }

    switch (this.score()) {
      case 4:
        return 'Strong';
      case 3:
        return 'Good';
      case 2:
        return 'Fair';
      default:
        return 'Weak';
    }
  });
}
