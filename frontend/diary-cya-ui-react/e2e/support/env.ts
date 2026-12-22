/** Where the throwaway stack from scripts/quality/e2e-diary-react.sh listens. */
export const BASE_URL = process.env['E2E_BASE_URL'] ?? 'http://localhost:14300';
export const API_URL = process.env['E2E_API_URL'] ?? 'http://localhost:18080';

// The real stack's default ports. The tests create users and people, and
// people belong to the whole diary/cya domain, so they would show up in the
// real person picker.
const REAL_STACK_PORTS = ['4300', '4301', '8080'];

for (const url of [BASE_URL, API_URL]) {
  if (REAL_STACK_PORTS.includes(new URL(url).port)) {
    throw new Error(`Refusing to run against ${url}: that's a port of the real stack.`);
  }
}
