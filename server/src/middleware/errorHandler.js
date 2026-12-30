export function notFound(req, res) {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
}
// eslint-disable-next-line
export function errorHandler(err, req, res, next) {
  console.error(`[${req.id ?? "-"}]`, err?.message || err);
  if (res.headersSent) return next(err);
  if (err.name === 'ZodError') return res.status(400).json({ error: err.issues?.[0]?.message || 'Invalid input' });
  if (err.name === 'CastError' || err.name === 'ValidationError') return res.status(400).json({ error: 'Invalid request data' });
  if (err.code === 'LIMIT_FILE_SIZE' || err.type === 'entity.too.large') return res.status(413).json({ error: 'Upload or request exceeds the size limit' });
  if (err.name === 'MulterError') return res.status(400).json({ error: 'Invalid multipart upload' });
  // Never leak raw provider JSON (e.g. Groq 404 blob) to the client
  if (err?.status === 429) return res.status(429).json({ error: "AI rate limit hit. Please wait and try again." });
  if (err.code === 'incomplete_reply') return res.status(502).json({ error: 'The AI did not finish its answer. Please retry.' });
  if (err?.status === 502) return res.status(502).json({ error: "AI model unavailable. Please try again in a moment." });
  const status = Number.isInteger(err.status) && err.status >= 400 && err.status <= 599 ? err.status : 500;
  res.status(status).json({ error: status >= 500 ? 'Internal server error' : err.message || 'Invalid request' });
}
