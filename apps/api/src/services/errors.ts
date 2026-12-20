export class HttpError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details: unknown = null,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export const notFound = (what: string) => new HttpError(404, 'NOT_FOUND', `${what} not found`);
export const conflict = (code: string, message: string, details: unknown = null) => new HttpError(409, code, message, details);
export const badRequest = (code: string, message: string, details: unknown = null) => new HttpError(400, code, message, details);
