const express = require('express');
const session = require('express-session');
const request = require('supertest');
const {
    createRequireLogin,
    getAuthVersion,
    nextAuthVersion
} = require('../../auth/sessionVersion');

describe('password reset session invalidation', () => {
    let app;
    let user;

    beforeEach(() => {
        user = { authVersion: 0 };
        const User = {
            findById: jest.fn(() => ({
                select: jest.fn(() => Promise.resolve(user))
            }))
        };

        app = express();
        app.use(session({
            secret: 'auth-session-test-secret',
            resave: false,
            saveUninitialized: false
        }));
        app.post('/login', (req, res) => {
            req.session.userId = 'test-user';
            req.session.authVersion = getAuthVersion(user.authVersion);
            res.sendStatus(204);
        });
        app.post('/legacy-login', (req, res) => {
            req.session.userId = 'test-user';
            res.sendStatus(204);
        });
        app.get('/protected', createRequireLogin(User), (req, res) => {
            res.sendStatus(200);
        });
        app.get('/logout', (req, res) => {
            req.session.destroy((error) => {
                if (error) return res.sendStatus(500);
                res.sendStatus(204);
            });
        });
    });

    test('revokes every older session and accepts a fresh login', async () => {
        const firstSession = request.agent(app);
        const secondSession = request.agent(app);
        const legacySession = request.agent(app);

        await firstSession.post('/login').expect(204);
        await secondSession.post('/login').expect(204);
        await legacySession.post('/legacy-login').expect(204);

        await firstSession.get('/protected').expect(200);
        await secondSession.get('/protected').expect(200);
        await legacySession.get('/protected').expect(200);

        user.authVersion = nextAuthVersion(user.authVersion);

        await firstSession.get('/protected').expect(401);
        await secondSession.get('/protected').expect(401);
        await legacySession.get('/protected').expect(401);

        const freshSession = request.agent(app);
        await freshSession.post('/login').expect(204);
        await freshSession.get('/protected').expect(200);
        await freshSession.get('/logout').expect(204);
        await freshSession.get('/protected').expect(401);
    });
});
