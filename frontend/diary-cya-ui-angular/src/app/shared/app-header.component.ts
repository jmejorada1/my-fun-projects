import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { AuthService } from '../core/auth.service';

@Component({
  selector: 'app-header',
  imports: [RouterLink, RouterLinkActive],
  template: `
    <header class="toolbar">
      <nav>
        <a routerLink="/" class="title">CYA Diary</a>
        <a routerLink="/entries/new" routerLinkActive="active" class="log-entry">Log entry</a>
      </nav>
      <span class="user">
        @if (currentUser(); as user) {
          <span class="username">{{ user.username }}</span>
        }
        <button type="button" (click)="logout()">Log out</button>
      </span>
    </header>
  `,
  styles: `
    .toolbar {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 0.5rem 1rem;
      padding: 0.75rem 1rem;
      border-bottom: 1px solid var(--border);
    }
    nav,
    .user {
      display: flex;
      align-items: center;
      gap: 1rem;
      min-width: 0;
    }
    a {
      color: var(--accent);
      text-decoration: none;
    }
    .title {
      font-weight: 600;
      color: var(--text);
    }
    .active {
      text-decoration: underline;
    }
    .username {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppHeaderComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly currentUser = this.auth.currentUser;

  logout(): void {
    this.auth.logout();
    this.router.navigateByUrl('/login');
  }
}
