/** An error whose message is written for the person using the app. */
export class UserError extends Error {
  override name = 'UserError';
}

export function errorMessage(error: unknown): string {
  return error instanceof UserError ? error.message : 'Something went wrong. Please try again.';
}
