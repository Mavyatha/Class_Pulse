const express = require('express');
const request = require('supertest');
const { createRateLimiter, createAuthRateLimiters, positiveInteger } = require('../../middleware/rateLimiter');
const { securityHeaders } = require('../../middleware/securityHeaders');
const { isTransactionUnsupported } = require('../../services/transactions');

function appWith(limiter, handler) {
    const app = express();
    app.use(express.json());
    app.post('/x', limiter, handler || ((req, res) => res.json({ ok: true })));
    return app;
}

describe('rate limiter', () => {
    test('blocks after max requests with Retry-After and 429 payload', async () => {
        const app = appWith(createRateLimiter({ windowMs: 60000, max: 2 }));
        expect((await request(app).post('/x')).status).toBe(200);
        expect((await request(app).post('/x')).status).toBe(200);
        const blocked = await request(app).post('/x');
        expect(blocked.status).toBe(429);
        expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
        expect(blocked.body.error).toBeTruthy();
    });

    test('window expires using the injected clock', async () => {
        let time = 1000;
        const app = appWith(createRateLimiter({ windowMs: 1000, max: 1, now: () => time }));
        expect((await request(app).post('/x')).status).toBe(200);
        expect((await request(app).post('/x')).status).toBe(429);
        time += 1001;
        expect((await request(app).post('/x')).status).toBe(200);
    });

    test('countOnlyFailures ignores successes and resets on success', async () => {
        const limiter = createRateLimiter({ windowMs: 60000, max: 2, countOnlyFailures: true, resetOnSuccess: true });
        const app = appWith(limiter, (req, res) => res.status(req.body.fail ? 401 : 200).json({}));
        for (let i = 0; i < 5; i += 1) expect((await request(app).post('/x').send({})).status).toBe(200);
        expect((await request(app).post('/x').send({ fail: true })).status).toBe(401);
        expect((await request(app).post('/x').send({})).status).toBe(200); // success clears the count
        expect((await request(app).post('/x').send({ fail: true })).status).toBe(401);
        expect((await request(app).post('/x').send({ fail: true })).status).toBe(401);
        expect((await request(app).post('/x').send({ fail: true })).status).toBe(429);
    });

    test('login limiter is keyed per account so other accounts are unaffected', async () => {
        const { login } = createAuthRateLimiters({ LOGIN_RATE_LIMIT_MAX: '2' });
        const app = appWith(login, (req, res) => res.status(401).json({}));
        await request(app).post('/x').send({ username: 'A@x.com' });
        await request(app).post('/x').send({ username: 'a@x.com ' });
        expect((await request(app).post('/x').send({ username: 'a@x.com' })).status).toBe(429);
        expect((await request(app).post('/x').send({ username: 'b@x.com' })).status).toBe(401);
    });

    test('positiveInteger falls back for invalid values', () => {
        expect(positiveInteger('5', 1)).toBe(5);
        expect(positiveInteger('0', 7)).toBe(7);
        expect(positiveInteger('abc', 7)).toBe(7);
        expect(positiveInteger(undefined, 7)).toBe(7);
    });
});

describe('security headers', () => {
    test('sets baseline headers and HSTS only in production', async () => {
        const make = (production) => {
            const app = express();
            app.use(securityHeaders({ production }));
            app.get('/', (req, res) => res.send('ok'));
            return app;
        };
        const dev = await request(make(false)).get('/');
        expect(dev.headers['x-content-type-options']).toBe('nosniff');
        expect(dev.headers['x-frame-options']).toBe('DENY');
        expect(dev.headers['strict-transport-security']).toBeUndefined();
        const prod = await request(make(true)).get('/');
        expect(prod.headers['strict-transport-security']).toMatch(/max-age/);
    });
});

describe('transaction support detection', () => {
    test('recognises standalone-server transaction errors', () => {
        expect(isTransactionUnsupported({ codeName: 'IllegalOperation' })).toBe(true);
        expect(isTransactionUnsupported({ message: 'Transaction numbers are only allowed on a replica set member or mongos' })).toBe(true);
        expect(isTransactionUnsupported(new Error('other'))).toBe(false);
        expect(isTransactionUnsupported(null)).toBe(false);
    });
});
