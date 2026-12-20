/**
 * Baseline security headers (no extra dependency).
 * A Content-Security-Policy is intentionally not set yet; it is listed in
 * KNOWN_LIMITATIONS.md as future hardening because it needs browser verification.
 */
function securityHeaders({ production = false } = {}) {
    return function securityHeadersMiddleware(req, res, next) {
        res.set({
            'X-Content-Type-Options': 'nosniff',
            'X-Frame-Options': 'DENY',
            'Referrer-Policy': 'strict-origin-when-cross-origin',
            'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
            'Cross-Origin-Opener-Policy': 'same-origin',
            'X-DNS-Prefetch-Control': 'off'
        });
        if (production) {
            res.set('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
        }
        next();
    };
}

module.exports = { securityHeaders };
