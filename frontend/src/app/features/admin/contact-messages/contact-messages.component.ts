import { DatePipe, TitleCasePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatPaginatorModule, type PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTableModule } from '@angular/material/table';
import {
  CONTACT_STATUSES,
  type AdminContactMessage,
  type ContactStatus,
} from '../../../core/models/contact.model';
import { PaginatedTable } from '../../../shared/utils/pagination';
import { ContactAdminService } from '../services/contact-admin.service';

@Component({
  selector: 'app-admin-contact-messages',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DatePipe,
    TitleCasePipe,
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatIconModule,
    MatPaginatorModule,
    MatProgressBarModule,
    MatSelectModule,
    MatTableModule,
  ],
  templateUrl: './contact-messages.component.html',
  styleUrl: './contact-messages.component.scss',
})
export class ContactMessagesComponent implements OnInit {
  private readonly contacts = inject(ContactAdminService);
  private readonly snackBar = inject(MatSnackBar);

  readonly table = new PaginatedTable<AdminContactMessage>({
    pageSize: 10,
    sortBy: 'createdAt',
    sortOrder: 'desc',
  });
  readonly statuses = CONTACT_STATUSES;
  readonly statusFilter = signal<ContactStatus | ''>('');
  readonly selected = signal<AdminContactMessage | null>(null);
  readonly displayedColumns = ['name', 'subject', 'status', 'createdAt', 'actions'];

  ngOnInit(): void {
    this.load();
  }

  onStatusFilter(status: ContactStatus | ''): void {
    this.statusFilter.set(status);
    this.table.setPage(1);
    this.load();
  }

  onPage(event: PageEvent): void {
    if (event.pageSize !== this.table.limit()) {
      this.table.setPageSize(event.pageSize);
    }

    this.table.setPage(event.pageIndex + 1);
    this.load();
  }

  view(message: AdminContactMessage): void {
    this.selected.set(message);
  }

  updateStatus(message: AdminContactMessage, status: ContactStatus): void {
    if (status === message.status) {
      return;
    }

    this.contacts.updateStatus(message.id, status).subscribe((updated) => {
      this.table.rows.update((rows) => rows.map((row) => (row.id === updated.id ? updated : row)));
      this.selected.update((current) => (current?.id === updated.id ? updated : current));
      this.snackBar.open('Contact status updated', 'Dismiss', { duration: 3000 });
    });
  }

  private load(): void {
    this.table.loading.set(true);

    this.contacts
      .list({
        page: this.table.page(),
        limit: this.table.limit(),
        sortBy: 'createdAt',
        sortOrder: this.table.sortOrder(),
        status: this.statusFilter() || undefined,
      })
      .subscribe({
        next: (result) => {
          this.table.setResult(result);
          this.table.loading.set(false);
          const current = this.selected();
          if (current) {
            const refreshed = result.data.find((message) => message.id === current.id);
            this.selected.set(refreshed ?? null);
          }
        },
        error: () => {
          this.table.loading.set(false);
        },
      });
  }
}
