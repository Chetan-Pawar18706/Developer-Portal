import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../../../environments/environment';
import type { ApiResponse, PaginatedData } from '../../../core/models/api.model';
import type {
  AdminContactMessage,
  ContactListQuery,
  ContactStatus,
} from '../../../core/models/contact.model';

@Injectable({ providedIn: 'root' })
export class ContactAdminService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/contact`;

  list(query: ContactListQuery): Observable<PaginatedData<AdminContactMessage>> {
    let params = new HttpParams()
      .set('page', query.page)
      .set('limit', query.limit)
      .set('sortBy', query.sortBy)
      .set('sortOrder', query.sortOrder);

    if (query.status) {
      params = params.set('status', query.status);
    }

    return this.http
      .get<ApiResponse<PaginatedData<AdminContactMessage>>>(this.baseUrl, { params })
      .pipe(map((response) => response.data));
  }

  updateStatus(id: string, status: ContactStatus): Observable<AdminContactMessage> {
    return this.http
      .patch<ApiResponse<{ message: AdminContactMessage }>>(`${this.baseUrl}/${id}/status`, {
        status,
      })
      .pipe(map((response) => response.data.message));
  }
}
