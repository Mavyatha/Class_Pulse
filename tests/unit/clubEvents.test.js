const express = require('express');
const request = require('supertest');
const { createClubRouter, eventValues, isHttpUrl } = require('../../routes/clubs');

const USER_ID = '507f1f77bcf86cd799439011';
const CLUB_ID = '507f1f77bcf86cd799439012';
const EVENT_ID = '507f1f77bcf86cd799439013';

function validEvent(overrides = {}) {
    const startsAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const registrationDeadline = new Date(startsAt.getTime() - 60 * 60 * 1000);
    return {
        title: 'Campus Showcase',
        description: 'Student club showcase',
        startsAt: startsAt.toISOString(),
        venue: 'Main Hall',
        registrationDeadline: registrationDeadline.toISOString(),
        capacity: 100,
        registrationLink: 'https://example.edu/register',
        ...overrides
    };
}

function createApp({ role, Club = {}, ClubMembership = {}, ClubEvent = {} }) {
    const user = { _id: USER_ID, role };
    const User = {
        findById: jest.fn(() => ({
            select: jest.fn().mockResolvedValue(user)
        }))
    };
    const app = express();
    app.use(express.json());
    app.use((req, res, next) => {
        req.session = { userId: USER_ID };
        next();
    });
    app.use('/clubs', createClubRouter({
        User,
        Club,
        ClubMembership,
        ClubEvent,
        ClubEventRegistration: {},
        requireLogin: (req, res, next) => next()
    }));
    return app;
}

describe('club event validation and authorization', () => {
    test('rejects invalid URLs and registration deadlines after the event', () => {
        expect(isHttpUrl('javascript:alert(1)')).toBe(false);
        expect(isHttpUrl('https://example.edu/events')).toBe(true);

        const values = validEvent({
            registrationLink: 'javascript:alert(1)',
            registrationDeadline: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString()
        });
        expect(eventValues(values).error).toMatch(/deadline must be before/i);
    });

    test('rejects malformed or missing event dates', () => {
        const result = eventValues(validEvent({ startsAt: 'tomorrow' }));
        expect(result.error).toMatch(/valid startsAt/i);
    });

    test('rejects oversized text and impossible calendar dates', () => {
        expect(eventValues(validEvent({ title: 'x'.repeat(161) })).error)
            .toMatch(/title must be text within the allowed length/i);
        expect(eventValues(validEvent({ startsAt: '2026-02-31T10:00:00.000Z' })).error)
            .toMatch(/valid startsAt/i);
    });

    test('students cannot create clubs or events', async () => {
        const app = createApp({ role: 'student' });
        const response = await request(app)
            .post('/clubs/events')
            .send({ clubId: CLUB_ID, ...validEvent() });

        expect(response.status).toBe(403);
    });

    test('returns a sanitized error when duplicate-membership recovery also fails', async () => {
        const Club = {
            findOne: jest.fn(() => ({
                select: jest.fn().mockResolvedValue({ _id: CLUB_ID })
            }))
        };
        const ClubMembership = {
            findOneAndUpdate: jest.fn().mockRejectedValue({ code: 11000 }),
            updateOne: jest.fn().mockRejectedValue(new Error('private database detail'))
        };
        const app = createApp({ role: 'student', Club, ClubMembership });
        const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});

        const response = await request(app).post(`/clubs/${CLUB_ID}/membership`);

        expect(response.status).toBe(500);
        expect(response.body).toEqual({ error: 'Unable to join this club right now' });
        expect(JSON.stringify(response.body)).not.toContain('private database detail');
        consoleError.mockRestore();
    });

    test('administrators can manage events owned by another coordinator', async () => {
        const club = { _id: CLUB_ID, coordinatorId: '507f1f77bcf86cd799439099', active: true };
        const Club = {
            findOne: jest.fn().mockResolvedValue(club)
        };
        const ClubEvent = {
            create: jest.fn().mockImplementation(async (event) => ({ _id: '507f1f77bcf86cd799439013', ...event }))
        };
        const app = createApp({ role: 'admin', Club, ClubEvent });

        const response = await request(app)
            .post('/clubs/events')
            .send({ clubId: CLUB_ID, status: 'draft', ...validEvent() });

        expect(response.status).toBe(201);
        expect(ClubEvent.create).toHaveBeenCalledWith(expect.objectContaining({
            status: 'draft',
            emailNotificationStatus: 'not_queued'
        }));
    });

    test('publishing a draft queues one event notice without sending email inline', async () => {
        const startsAt = new Date(Date.now() + 2 * 60 * 60 * 1000);
        const event = {
            _id: EVENT_ID,
            clubId: CLUB_ID,
            status: 'draft',
            title: 'Campus Showcase',
            description: 'Showcase',
            startsAt,
            registrationDeadline: new Date(startsAt.getTime() - 60 * 60 * 1000),
            venue: 'Main Hall',
            emailNotificationStatus: 'not_queued',
            save: jest.fn().mockResolvedValue(undefined)
        };
        const ClubEvent = { findOne: jest.fn().mockResolvedValue(event) };
        const Club = {
            findById: jest.fn(() => ({
                select: jest.fn().mockResolvedValue({ _id: CLUB_ID, coordinatorId: USER_ID })
            }))
        };
        const app = createApp({ role: 'clubCoordinator', Club, ClubEvent });

        const response = await request(app)
            .patch(`/clubs/events/${EVENT_ID}`)
            .send({ status: 'published' });

        expect(response.status).toBe(200);
        expect(event.status).toBe('published');
        expect(event.emailNotificationStatus).toBe('queued');
        expect(event.emailEnqueuedAt).toBeInstanceOf(Date);
        expect(event.save).toHaveBeenCalledTimes(1);
    });

    test('editing a published event does not enqueue a second notice', async () => {
        const enqueuedAt = new Date('2026-03-01T10:00:00.000Z');
        const event = {
            _id: EVENT_ID,
            clubId: CLUB_ID,
            status: 'published',
            title: 'Campus Showcase',
            description: 'Original',
            startsAt: new Date('2027-03-10T10:00:00.000Z'),
            registrationDeadline: new Date('2027-03-08T10:00:00.000Z'),
            venue: 'Main Hall',
            emailNotificationStatus: 'sent',
            emailEnqueuedAt: enqueuedAt,
            save: jest.fn().mockResolvedValue(undefined)
        };
        const ClubEvent = { findOne: jest.fn().mockResolvedValue(event) };
        const Club = {
            findById: jest.fn(() => ({
                select: jest.fn().mockResolvedValue({ _id: CLUB_ID, coordinatorId: USER_ID })
            }))
        };
        const app = createApp({ role: 'clubCoordinator', Club, ClubEvent });

        const response = await request(app)
            .patch(`/clubs/events/${EVENT_ID}`)
            .send({ description: 'Updated details' });

        expect(response.status).toBe(200);
        expect(event.description).toBe('Updated details');
        expect(event.emailNotificationStatus).toBe('sent');
        expect(event.emailEnqueuedAt).toBe(enqueuedAt);
    });

    test.each([
        ['draft', 'not_queued'],
        ['published', 'queued']
    ])('creating a %s event sets email delivery to %s', async (status, emailNotificationStatus) => {
        const club = { _id: CLUB_ID, coordinatorId: USER_ID, active: true };
        const Club = {
            findOne: jest.fn().mockResolvedValue(club)
        };
        const ClubEvent = {
            create: jest.fn().mockImplementation(async (event) => ({ _id: '507f1f77bcf86cd799439013', ...event }))
        };
        const app = createApp({ role: 'clubCoordinator', Club, ClubEvent });

        const response = await request(app)
            .post('/clubs/events')
            .send({ clubId: CLUB_ID, status, ...validEvent() });

        expect(response.status).toBe(201);
        expect(ClubEvent.create).toHaveBeenCalledWith(expect.objectContaining({
            status,
            emailNotificationStatus,
            emailEnqueuedAt: status === 'published' ? expect.any(Date) : null
        }));
    });
});
