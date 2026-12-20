const express = require('express');
const session = require('express-session');
const request = require('supertest');
const { createRequireRole } = require('../../auth/authorization');

describe('role authorization', () => {
    function createApp(role) {
        const foundUser = role === 'missing' ? null : { role };
        const User = {
            findById: jest.fn(() => ({
                select: jest.fn(() => Promise.resolve(foundUser))
            }))
        };
        const app = express();
        app.use(session({
            secret: 'role-authorization-test-secret',
            resave: false,
            saveUninitialized: false
        }));
        app.post('/login', (req, res) => {
            req.session.userId = 'test-user';
            res.sendStatus(204);
        });
        app.get('/admin', createRequireRole(User, 'admin'), (req, res) => {
            res.json({ role: req.userRole });
        });
        return app;
    }

    test('allows an authorized role and rejects other roles', async () => {
        const admin = request.agent(createApp('admin'));
        const student = request.agent(createApp('student'));

        await admin.post('/login').expect(204);
        await student.post('/login').expect(204);

        await admin.get('/admin').expect(200, { role: 'admin' });
        await student.get('/admin').expect(403);
    });

    test('treats a legacy account without a role as a student', async () => {
        const student = request.agent(createApp(undefined));
        await student.post('/login').expect(204);
        await student.get('/admin').expect(403);
    });
});
