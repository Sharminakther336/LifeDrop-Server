// 404 + central error handling. Every error uses { success:false, message }.
import { ApiError } from '../utils/http.js';

export function notFound(req, res) {
  res.status(404).json({ success: false, message: `Route not found: ${req.method} ${req.originalUrl}` });
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (err instanceof ApiError) {
    return res.status(err.status).json({ success: false, message: err.message });
  }
  // Invalid JSON body sent by the client.
  if (err.type === 'entity.parse.failed' || err instanceof SyntaxError) {
    return res.status(400).json({ success: false, message: 'Invalid JSON in request body.' });
  }
  console.error('Unexpected error:', err);
  return res.status(500).json({ success: false, message: 'Internal server error.' });
}
