const express = require('express');
const request = require('supertest');
const { createAnnouncementRouter } = require('../../routes/announcements');

const USER_ID = '507f1f77bcf86cd799439011';
const NOTIFICATION_ID = '507f1f77bcf86cd799439012';

function createApp({ role, Notification = {} }) {
    const User = {
        findById: jest.fn(() => ({
            select: jest.fn().mockResolvedValue({ _id: USER_ID, role, department: 'Engineering' })
        }))
    };
    const app = express();
    app.use(express.json());
    app.use((req, res, next) => {
        req.session = { userId: USER_ID };
        next();
    });
    app.use('/portal', createAnnouncementRouter({
        User,
        Subject: {},
        Department: {},
        Section: {},
        Announcement: {},
        Notification,
        requireLogin: (req, res, next) => next()
    }));
    return app;
}

describe('announcement and notification authorization', () => {
    test('students cannot publish announcements', async () => {
        const app = createApp({ role: 'student' });

        const response = await request(app)
            .post('/portal/announcements')
            .send({ title: 'Notice', body: 'Message', audience: 'all' });

        expect(response.status).toBe(403);
        expect(response.body.error).toMatch(/Faculty or administrator/);
    });

    test('a user cannot mark another account notification as read', async () => {
        const Notification = {
            findOneAndUpdate: jest.fn().mockResolvedValue(null)
        };
        const app = createApp({ role: 'student', Notification });

        const response = await request(app)
            .patch(`/portal/notifications/${NOTIFICATION_ID}/read`);

        expect(response.status).toBe(404);
        expect(Notification.findOneAndUpdate).toHaveBeenCalledWith(
            { _id: NOTIFICATION_ID, userId: USER_ID },
            expect.objectContaining({ $set: expect.objectContaining({ readAt: expect.any(Date) }) }),
            { returnDocument: 'after' }
        );
    });
});
