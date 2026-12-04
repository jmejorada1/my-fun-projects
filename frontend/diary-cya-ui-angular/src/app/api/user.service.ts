import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiConfigService } from '../core/api-config';
import { DiaryUser } from '../core/auth.service';

/** The posts API's `/dev/users` endpoints, scoped to the diary domain by the interceptor. */
@Injectable({ providedIn: 'root' })
export class UserService {
  private readonly http = inject(HttpClient);
  private readonly apiConfig = inject(ApiConfigService);

  /** Fails with status 404 when no user has that username. */
  findByUsername(username: string): Observable<DiaryUser> {
    return this.http.get<DiaryUser>(
      `${this.apiConfig.baseUrl()}/dev/users/by-username/${encodeURIComponent(username)}`,
    );
  }

  /** Fails with status 409 when the username or email is taken. */
  register(username: string, email: string): Observable<DiaryUser> {
    return this.http.post<DiaryUser>(`${this.apiConfig.baseUrl()}/dev/users`, { username, email });
  }
}
