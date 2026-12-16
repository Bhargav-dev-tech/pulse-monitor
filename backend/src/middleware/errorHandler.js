export function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error);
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
