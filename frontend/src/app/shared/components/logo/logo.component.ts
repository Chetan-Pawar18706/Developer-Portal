import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export type LogoVariant = 'full' | 'mark' | 'mono';
export type LogoSize = 'sm' | 'md' | 'lg';

let logoInstanceCount = 0;

@Component({
  selector: 'app-logo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'app-logo',
    role: 'img',
    'aria-label': 'DevPortal',
    '[class.logo-full]': "variant() === 'full'",
    '[class.logo-mark]': "variant() !== 'full'",
    '[class.size-sm]': "size() === 'sm'",
    '[class.size-md]': "size() === 'md'",
    '[class.size-lg]': "size() === 'lg'",
  },
  templateUrl: './logo.component.html',
  styleUrl: './logo.component.scss',
})
export class LogoComponent {
  readonly variant = input<LogoVariant>('full');
  readonly size = input<LogoSize>('md');

  private readonly instance = (logoInstanceCount += 1);
  readonly gradientId = `devportal-gradient-${this.instance}`;
  readonly gradientFill = computed(() => `url(#${this.gradientId})`);
}
