import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { Observable } from 'rxjs';
import { UserService } from '../../api/user.service';
import { AuthService, DiaryUser } from '../../core/auth.service';
import { AppHttpError } from '../../core/error.interceptor';

/** Finds the user by username; if there's none, asks for an email and registers them. */
@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule],
  templateUrl: './login.component.html',
  styleUrl: './login.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginComponent {
  private readonly users = inject(UserService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly form = new FormGroup({
    username: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(64)],
    }),
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email, Validators.maxLength(255)],
    }),
  });
  readonly username = this.form.controls.username;
  readonly email = this.form.controls.email;

  readonly registering = signal(false);
  readonly submitting = signal(false);
  readonly errorMessage = signal<string | null>(null);

  submit(): void {
    if (this.submitting()) {
      return;
    }
    if (this.registering()) {
      this.register();
    } else {
      this.logIn();
    }
  }

  useAnotherUsername(): void {
    this.registering.set(false);
    this.errorMessage.set(null);
  }

  private logIn(): void {
    if (this.username.invalid) {
      this.username.markAsTouched();
      return;
    }
    this.send(this.users.findByUsername(this.username.value.trim()), (err) => {
      if (err instanceof AppHttpError && err.status === 404) {
        this.registering.set(true);
        return null;
      }
      return messageOf(err, 'Login failed.');
    });
  }

  private register(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const request = this.users.register(this.username.value.trim(), this.email.value);
    this.send(request, (err) => messageOf(err, 'Registration failed.'));
  }

  private send(request: Observable<DiaryUser>, onError: (err: unknown) => string | null): void {
    this.submitting.set(true);
    this.errorMessage.set(null);
    request.subscribe({
      next: (user) => {
        this.submitting.set(false);
        this.auth.setCurrentUser(user);
        this.router.navigateByUrl('/');
      },
      error: (err: unknown) => {
        this.submitting.set(false);
        this.errorMessage.set(onError(err));
      },
    });
  }
}

function messageOf(err: unknown, fallback: string): string {
  return err instanceof AppHttpError ? err.message : fallback;
}
