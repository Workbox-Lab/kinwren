/** Failure with a Firebase callable error code. index.ts turns it into an HttpsError. */
export type FlowCode =
  | 'invalid-argument'
  | 'unauthenticated'
  | 'permission-denied'
  | 'not-found'
  | 'already-exists'
  | 'failed-precondition'
  | 'resource-exhausted'
  | 'internal';

export class FlowError extends Error {
  constructor(
    readonly code: FlowCode,
    message: string,
  ) {
    super(message);
    this.name = 'FlowError';
  }
}
