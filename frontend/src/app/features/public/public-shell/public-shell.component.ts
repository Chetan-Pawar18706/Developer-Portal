import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { ThemeService } from '../../../core/services/theme.service';
import { LogoComponent } from '../../../shared/components/logo/logo.component';
import { CONTACT_INFO } from '../contact-info';

@Component({
  selector: 'app-public-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    LogoComponent,
  ],
  templateUrl: './public-shell.component.html',
  styleUrl: './public-shell.component.scss',
})
export class PublicShellComponent {
  private readonly auth = inject(AuthService);
  readonly theme = inject(ThemeService);
  readonly contact = CONTACT_INFO;

  readonly isLoggedIn = this.auth.isLoggedIn;
  readonly menuOpen = signal(false);
  readonly year = new Date().getFullYear();

  readonly workspaceLabel = computed(() => (this.isLoggedIn() ? 'Open dashboard' : 'Login'));
  readonly workspaceRoute = computed(() => (this.isLoggedIn() ? '/dashboard' : '/auth/login'));
  readonly secondaryLabel = computed(() => (this.isLoggedIn() ? 'Your profile' : 'Register'));
  readonly secondaryRoute = computed(() => (this.isLoggedIn() ? '/profile' : '/auth/register'));

  toggleMenu(): void {
    this.menuOpen.update((open) => !open);
  }

  closeMenu(): void {
    this.menuOpen.set(false);
  }
}
