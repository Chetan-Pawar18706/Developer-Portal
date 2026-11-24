import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ContactService } from '../../../core/services/contact.service';
import { getErrorMessage } from '../../../shared/utils/http-error';
import { CONTACT_INFO } from '../contact-info';

type ContactControlName = 'name' | 'email' | 'subject' | 'message';

@Component({
  selector: 'app-contact',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressBarModule,
  ],
  templateUrl: './contact.component.html',
  styleUrl: './contact.component.scss',
})
export class ContactComponent {
  private readonly contacts = inject(ContactService);
  private readonly snackBar = inject(MatSnackBar);

  readonly contact = CONTACT_INFO;
  readonly loading = signal(false);
  readonly submitted = signal(false);

  readonly form = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(2), Validators.maxLength(80)],
    }),
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email, Validators.maxLength(254)],
    }),
    subject: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(3), Validators.maxLength(150)],
    }),
    message: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(10), Validators.maxLength(2000)],
    }),
    // Hidden honeypot. Real users leave it empty; bots tend to fill every field.
    website: new FormControl('', { nonNullable: true }),
  });

  hasError(controlName: ContactControlName): boolean {
    const control = this.form.controls[controlName];
    return control.invalid && (control.touched || this.submitted());
  }

  errorFor(controlName: ContactControlName): string {
    const control = this.form.controls[controlName];

    if (control.hasError('required')) {
      return 'This field is required.';
    }
    if (control.hasError('email')) {
      return 'Enter a valid email address.';
    }
    if (control.hasError('minlength')) {
      const minimum = control.getError('minlength').requiredLength as number;
      return `Use at least ${minimum} characters.`;
    }
    if (control.hasError('maxlength')) {
      const maximum = control.getError('maxlength').requiredLength as number;
      return `Use at most ${maximum} characters.`;
    }
    return 'Check this value.';
  }

  submit(): void {
    this.submitted.set(true);

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.loading.set(true);
    this.contacts.submit(this.form.getRawValue()).subscribe({
      next: () => {
        this.loading.set(false);
        this.submitted.set(false);
        this.form.reset({ name: '', email: '', subject: '', message: '', website: '' });
        this.snackBar.open('Thanks! Your message has been received.', 'Dismiss', {
          duration: 4000,
          horizontalPosition: 'right',
          verticalPosition: 'bottom',
        });
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.snackBar.open(getErrorMessage(error, 'Unable to send your message.'), 'Dismiss', {
          duration: 5000,
          horizontalPosition: 'right',
          verticalPosition: 'bottom',
          panelClass: 'app-snackbar-error',
        });
      },
    });
  }
}
