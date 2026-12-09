const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function csrfProtection(req, res, next) {
  if (!MUTATING_METHODS.has(req.method.toUpperCase())) {
    next();
    return;
  }

  const requestedWith = req.headers['x-requested-with'];
  if (requestedWith !== 'TaskFlow') {
    res.status(403).json({
      success: false,
      error: 'Forbidden: Missing security request header.',
    });
    return;
  }

  const origin = req.headers.origin;
  if (typeof origin === 'string' && origin.length > 0) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      const forwardedHost =
        typeof req.headers['x-forwarded-host'] === 'string'
          ? req.headers['x-forwarded-host'].split(',')[0].trim().toLowerCase()
          : '';
      const reqHost = (req.headers.host || '').toLowerCase();

      if (originHost !== reqHost && (!forwardedHost || originHost !== forwardedHost)) {
        res.status(403).json({
          success: false,
          error: 'Forbidden: Cross-origin request rejected.',
        });
        return;
      }
    } catch {
      res.status(403).json({
        success: false,
        error: 'Forbidden: Invalid Origin header.',
      });
      return;
    }
  }

  next();
}
