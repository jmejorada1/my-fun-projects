import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { catchError, throwError } from 'rxjs';

/** Shape of the backend's RFC 7807 ProblemDetail error body. */
interface ProblemDetail {
  detail?: string;
  errors?: Record<string, string>;
}

/** Every failed request becomes one of these, with a message fit to show the user. */
export class AppHttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly fieldErrors?: Record<string, string>,
  ) {
    super(message);
  }
}

export const errorInterceptor: HttpInterceptorFn = (req, next) =>
  next(req).pipe(catchError((error: HttpErrorResponse) => throwError(() => toAppHttpError(error))));

function toAppHttpError(error: HttpErrorResponse): AppHttpError {
  if (error.status === 0) {
    return new AppHttpError('Could not reach the server. Check that the stack is running.', 0);
  }
  const problem = error.error as ProblemDetail | null;
  const message = problem?.detail ?? `Request failed (${error.status}).`;
  return new AppHttpError(message, error.status, problem?.errors);
}
