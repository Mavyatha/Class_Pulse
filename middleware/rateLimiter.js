/**
 * Small in-memory fixed-window rate limiter (no extra dependency).
 *
 * Limitation: counters live in process memory, so they reset on restart and are
 * not shared between multiple server instances. See KNOWN_LIMITATIONS.md.
 */
function positiveInteger(value, fallback) {
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function createRateLimiter({
    windowMs,
    max,
    message = 'Too many requests. Please try again later.',
    keyGenerator = (req) => req.ip,
    countOnlyFailures = false,
    resetOnSuccess = false,
    store = new Map(),
    now = Date.now
}) {
    const MAX_TRACKED_KEYS = 10000;

    function sweep(timestamp) {
        for (const [key, entry] of store) {
            if (entry.resetAt <= timestamp) store.delete(key);
        }
    }

    function entryFor(key, timestamp) {
        let entry = store.get(key);
        if (!entry || entry.resetAt <= timestamp) {
            if (store.size >= MAX_TRACKED_KEYS) sweep(timestamp);
            entry = { count: 0, resetAt: timestamp + windowMs };
            store.set(key, entry);
        }
        return entry;
    }

    function middleware(req, res, next) {
        const key = keyGenerator(req);
        if (!key) return next();

        const timestamp = now();
        const entry = entryFor(key, timestamp);
        if (entry.count >= max) {
            const retryAfterSeconds = Math.max(1, Math.ceil((entry.resetAt - timestamp) / 1000));
            res.set('Retry-After', String(retryAfterSeconds));
            return res.status(429).json({ error: message, retryAfterSeconds });
        }

        if (countOnlyFailures) {
            res.on('finish', () => {
                if (res.statusCode >= 400) {
                    entryFor(key, now()).count += 1;
                } else if (resetOnSuccess) {
                    store.delete(key);
                }
            });
        } else {
            entry.count += 1;
        }
        return next();
    }

    middleware.reset = (key) => (key === undefined ? store.clear() : store.delete(key));
    return middleware;
}

function normalizedKeyPart(value) {
    return String(value || '').trim().toLowerCase().slice(0, 254);
}

function createAuthRateLimiters(env = process.env) {
    const fifteenMinutes = 15 * 60 * 1000;
    const oneHour = 60 * 60 * 1000;
    return {
        // Failed sign-ins per IP + account (a shared campus IP must not lock everyone out).
        login: createRateLimiter({
            windowMs: fifteenMinutes,
            max: positiveInteger(env.LOGIN_RATE_LIMIT_MAX, 10),
            message: 'Too many failed sign-in attempts. Please wait before trying again.',
            keyGenerator: (req) => `${req.ip}|${normalizedKeyPart(req.body?.username)}`,
            countOnlyFailures: true,
            resetOnSuccess: true
        }),
        register: createRateLimiter({
            windowMs: oneHour,
            max: positiveInteger(env.REGISTER_RATE_LIMIT_MAX, 100),
            message: 'Too many registration attempts from this network. Please try again later.'
        }),
        forgotPassword: createRateLimiter({
            windowMs: oneHour,
            max: positiveInteger(env.FORGOT_PASSWORD_RATE_LIMIT_MAX, 5),
            message: 'Too many password reset requests. Please try again later.',
            keyGenerator: (req) => `${req.ip}|${normalizedKeyPart(req.body?.email)}`
        }),
        resetPassword: createRateLimiter({
            windowMs: oneHour,
            max: positiveInteger(env.RESET_PASSWORD_RATE_LIMIT_MAX, 20),
            message: 'Too many password reset attempts. Please try again later.',
            countOnlyFailures: true
        })
    };
}

module.exports = { createRateLimiter, createAuthRateLimiters, positiveInteger };
