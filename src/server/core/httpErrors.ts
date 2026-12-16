import type { ErrorRequestHandler } from 'express';
import { STATUS_CODES } from 'http';
import type { ZodError, ZodType } from 'zod';

import { captureError } from './errorTracking';
import { KvValueTooLargeError } from './kv/errors';

const FIRST_CLIENT_ERROR = 400;
const LAST_CLIENT_ERROR = 499;
const HTTP_BAD_REQUEST = 400;
const HTTP_TOO_LARGE = 413;
const HTTP_SERVER_ERROR = 500;
// body-parser marks its errors with `type`
const BODY_ERROR_STATUS: Record<string, number> = {
  'entity.parse.failed': HTTP_BAD_REQUEST,
  'entity.too.large': HTTP_TOO_LARGE,
};
/** Polish, because app screens show the server message as it is. */
export const DATA_TOO_LARGE_MESSAGE = 'Za dużo danych do zapisania. Usuń część danych i spróbuj ponownie.';

const BODY_ERROR_MESSAGE: Record<number, string> = {
  [HTTP_BAD_REQUEST]: 'Invalid JSON',
  [HTTP_TOO_LARGE]: DATA_TOO_LARGE_MESSAGE,
};

/** An error that `jsonErrorHandler` turns into a response with this status. */
export class HttpError extends Error {
  /** @param status - HTTP status. @param message - Text sent to the client. */
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/**
 * One readable line for a failed validation: `path: message; path: message`.
 * @param error - Zod error.
 */
export const formatZodError = (error: ZodError): string =>
  error.issues.map((issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`).join('; ');

/**
 * Validates a value with a schema.
 * @throws HttpError 400 with a readable message.
 */
export const parseWith = <T>(schema: ZodType<T>, value: unknown): T => {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new HttpError(HTTP_BAD_REQUEST, formatZodError(parsed.error));
  return parsed.data;
};

/**
 * Reads the status that libraries put on their errors (`send` and body-parser set `status` and `statusCode`).
 * @param error - Anything that was thrown.
 * @returns the status when it is a 4xx, otherwise undefined.
 */
export const clientErrorStatus = (error: unknown): number | undefined => {
  if (typeof error !== 'object' || error === null) return undefined;
  const status = 'status' in error ? error.status : 'statusCode' in error ? error.statusCode : undefined;
  return typeof status === 'number' && status >= FIRST_CLIENT_ERROR && status <= LAST_CLIENT_ERROR ? status : undefined;
};

/**
 * Express error handler that reports server errors and passes every error on, so the answer does not change.
 * Client errors (4xx) are not reported: they are not bugs. Register it after all routes, for apps that use
 * the default Express error answer.
 */
export const reportServerErrors: ErrorRequestHandler = (error, _req, _res, next) => {
  if (!clientErrorStatus(error)) captureError(error);
  next(error);
};

/**
 * Last-resort Express error handler that answers JSON: HttpError with its status, malformed body 400,
 * too large 413, a kv value over its size limit 413 with a Polish message (reported: the data outgrew the limit),
 * other client errors (e.g. 404 from `res.sendFile`) with their own status, anything else 500
 * (logged and reported, without the stack in the response). Client errors are not reported: they are not bugs.
 * Register it after all routes, for apps with a JSON API.
 */
export const jsonErrorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof HttpError) {
    res.status(error.status).json({ error: error.message });
    return;
  }
  if (error instanceof KvValueTooLargeError) {
    console.error('[Server] kv value too large:', error.message);
    captureError(error);
    res.status(HTTP_TOO_LARGE).json({ error: DATA_TOO_LARGE_MESSAGE });
    return;
  }
  const status = BODY_ERROR_STATUS[error?.type];
  if (status) {
    res.status(status).json({ error: BODY_ERROR_MESSAGE[status] });
    return;
  }
  const clientStatus = clientErrorStatus(error);
  if (clientStatus) {
    res.status(clientStatus).json({ error: STATUS_CODES[clientStatus] ?? 'Bad request' });
    return;
  }
  console.error('[Server] unhandled error:', error);
  captureError(error);
  res.status(HTTP_SERVER_ERROR).json({ error: 'Internal server error' });
};
