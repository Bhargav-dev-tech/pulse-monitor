import mongoose from 'mongoose';
import { AppError } from '../utils/AppError.js';

export function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error);
  }

  if (error instanceof AppError) {
    const { status, code, message, details } = error;
    return res.status(status).json({ error: { code, message, details } });
  }

  if (error instanceof URIError && error.status === 400) {
    return res.status(400).json({
      error: { code: 'INVALID_PATH', message: 'Invalid request path.' },
    });
  }

  if (
    error instanceof mongoose.mongo.MongoServerSelectionError ||
    error instanceof mongoose.mongo.MongoNetworkError ||
    error instanceof mongoose.mongo.MongoOperationTimeoutError ||
    error instanceof mongoose.mongo.MongoNotConnectedError ||
    (error instanceof mongoose.mongo.MongoDriverError && error.name === 'WaitQueueTimeoutError')
  ) {
    return res.status(503).json({
      error: { code: 'DATABASE_UNAVAILABLE', message: 'Database unavailable.' },
    });
  }

  switch (error.type) {
    case 'entity.parse.failed':
      return res.status(400).json({
        error: { code: 'INVALID_JSON', message: 'Invalid JSON body.' },
      });
    case 'entity.too.large':
      return res.status(413).json({
        error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large.' },
      });
    case 'charset.unsupported':
    case 'encoding.unsupported':
      return res.status(415).json({
        error: { code: 'UNSUPPORTED_ENCODING', message: 'Unsupported request encoding.' },
      });
    default:
      console.error('Unhandled request error', req.method, error.name);
      return res.status(500).json({
        error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred.' },
      });
  }
}
