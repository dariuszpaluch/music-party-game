import type { ErrorRequestHandler } from 'express';
import { STATUS_CODES } from 'http';
import { constants } from 'http2';
import type { ZodError, ZodType } from 'zod';

import { captureError } from './errorTracking';
import { KvValueTooLargeError } from './kv/errors';

const FIRST_CLIENT_ERROR = constants.HTTP_STATUS_BAD_REQUEST;
const LAST_CLIENT_ERROR = 499;
const BODY_ERROR_STATUS: Record<string, number> = {
  'entity.parse.failed': constants.HTTP_STATUS_BAD_REQUEST,
  'entity.too.large': constants.HTTP_STATUS_PAYLOAD_TOO_LARGE,
};
export const DATA_TOO_LARGE_MESSAGE = 'Za dużo danych do zapisania. Usuń część danych i spróbuj ponownie.';

const BODY_ERROR_MESSAGE: Record<number, string> = {
  [constants.HTTP_STATUS_BAD_REQUEST]: 'Invalid JSON',
  [constants.HTTP_STATUS_PAYLOAD_TOO_LARGE]: DATA_TOO_LARGE_MESSAGE,
};

/** An error that `jsonErrorHandler` turns into a response with this status. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** One line: `path: message; path: message`. */
export const formatZodError = (error: ZodError): string =>
  error.issues.map((issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`).join('; ');

/** Throws `HttpError` 400 with a readable message when the value does not fit the schema. */
export const parseWith = <T>(schema: ZodType<T>, value: unknown): T => {
  const parsed = schema.safeParse(value);

  if (!parsed.success) {
    throw new HttpError(constants.HTTP_STATUS_BAD_REQUEST, formatZodError(parsed.error));
  }

  return parsed.data;
};

/** Returns the 4xx `status` or `statusCode` that a library put on an error, otherwise undefined. */
export const clientErrorStatus = (error: unknown): number | undefined => {
  if (typeof error !== 'object' || error === null) {
    return undefined;
  }

  const status = statusFieldOf(error);

  return typeof status === 'number' && status >= FIRST_CLIENT_ERROR && status <= LAST_CLIENT_ERROR ? status : undefined;
};

const statusFieldOf = (error: object): unknown => {
  if ('status' in error) {
    return error.status;
  }

  if ('statusCode' in error) {
    return error.statusCode;
  }

  return undefined;
};

/**
 * Register it after all routes. Answers JSON. Client errors are not reported. Anything else answers 500 without the
 * stack, and is logged and reported.
 */
export const jsonErrorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) {
    return next(error);
  }

  if (error instanceof HttpError) {
    res.status(error.status).json({ error: error.message });

    return;
  }

  if (error instanceof KvValueTooLargeError) {
    console.error('[Server] kv value too large:', error.message);
    captureError(error);
    res.status(constants.HTTP_STATUS_PAYLOAD_TOO_LARGE).json({ error: DATA_TOO_LARGE_MESSAGE });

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
  res.status(constants.HTTP_STATUS_INTERNAL_SERVER_ERROR).json({ error: 'Internal server error' });
};
