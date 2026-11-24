import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../../environments/environment';
import type { ApiResponse } from '../models/api.model';
import type { ContactReceipt, SubmitContactRequest } from '../models/contact.model';

@Injectable({ providedIn: 'root' })
export class ContactService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/contact`;

  submit(input: SubmitContactRequest): Observable<ContactReceipt> {
    return this.http
      .post<ApiResponse<{ message: { id: string } | null }>>(this.baseUrl, input)
      .pipe(map((response) => ({ id: response.data.message?.id ?? null })));
  }
}
