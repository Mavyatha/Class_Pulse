const { runClubEventEmailJob } = require('../../services/clubEventEmailNotifications');

function query(resolve) {
    return {
        sort() { return this; },
        limit() { return this; },
        select() { return this; },
        lean() { return Promise.resolve(resolve()); },
        then(onFulfilled, onRejected) {
            return Promise.resolve(resolve()).then(onFulfilled, onRejected);
        }
    };
}

function createMailerFixture() {
    const now = new Date('2026-03-01T10:00:00.000Z');
    const student = {
        _id: 'student-1',
        role: 'student',
        email: 'student@example.edu',
        name: 'Student One',
        createdAt: new Date('2025-01-01T00:00:00.000Z')
    };
    const event = {
        _id: 'event-1',
        status: 'published',
        deletedAt: null,
        emailNotificationStatus: 'queued',
        emailEnqueuedAt: now,
        emailCursorId: null,
        emailLockToken: '',
        emailLockUntil: null,
        emailRecipientCount: 0,
        emailSentCount: 0,
        emailFailedCount: 0,
        title: 'Campus Showcase',
        description: 'A club showcase',
        startsAt: new Date('2026-03-10T10:00:00.000Z'),
        venue: 'Main Hall',
        registrationDeadline: new Date('2026-03-08T10:00:00.000Z'),
        registrationLink: 'https://example.edu/register'
    };
    const deliveries = [];

    function applyUpdate(target, update) {
        Object.assign(target, update.$set || {});
        for (const [key, increment] of Object.entries(update.$inc || {})) {
            target[key] = (target[key] || 0) + increment;
        }
    }

    const ClubEvent = {
        find: jest.fn((filter) => query(() => (
            event.status === 'published' &&
            event.deletedAt === null &&
            ['queued', 'processing'].includes(event.emailNotificationStatus) &&
            (!event.emailLockUntil || event.emailLockUntil <= filter.$or[1].emailLockUntil.$lte)
                ? [{ _id: event._id }]
                : []
        ))),
        findOneAndUpdate: jest.fn((filter, update) => {
            if (event._id !== filter._id || event.deletedAt !== null || event.status !== 'published' ||
                !['queued', 'processing'].includes(event.emailNotificationStatus) ||
                (event.emailLockUntil && event.emailLockUntil > filter.$or[1].emailLockUntil.$lte)) {
                return Promise.resolve(null);
            }
            applyUpdate(event, update);
            return Promise.resolve({ ...event });
        }),
        findOne: jest.fn((filter) => query(() => {
            if (filter._id !== event._id || filter.emailLockToken !== event.emailLockToken ||
                event.status !== 'published' || event.deletedAt !== null) return null;
            return { ...event, save: async function save() { Object.assign(event, this); } };
        })),
        updateOne: jest.fn(async (filter, update) => {
            if (filter._id === event._id &&
                (!filter.emailLockToken || filter.emailLockToken === event.emailLockToken)) {
                applyUpdate(event, update);
            }
            return { modifiedCount: 1 };
        }),
        findById: jest.fn(() => query(() => ({ ...event })))
    };

    const ClubEventEmailDelivery = {
        find: jest.fn((filter) => query(() => deliveries
            .filter((delivery) => delivery.eventId === filter.eventId && delivery.status === filter.status)
            .map((delivery) => ({ ...delivery })))),
        countDocuments: jest.fn(async (filter) => deliveries
            .filter((delivery) => delivery.eventId === filter.eventId && delivery.status === filter.status)
            .length),
        bulkWrite: jest.fn(async (operations) => {
            let upsertedCount = 0;
            for (const operation of operations) {
                const values = operation.updateOne.update.$setOnInsert;
                if (!deliveries.some((delivery) => delivery.eventId === values.eventId &&
                    delivery.studentId === values.studentId)) {
                    deliveries.push({
                        _id: `delivery-${upsertedCount + 1}`,
                        ...values,
                        createdAt: now,
                        updatedAt: now,
                        attempts: 0
                    });
                    upsertedCount += 1;
                }
            }
            return { upsertedCount };
        }),
        findOneAndUpdate: jest.fn(async (filter, update) => {
            const delivery = deliveries.find((item) => item._id === filter._id && item.status === filter.status);
            if (!delivery) return null;
            applyUpdate(delivery, update);
            return { ...delivery };
        }),
        updateOne: jest.fn(async (filter, update) => {
            const delivery = deliveries.find((item) => item._id === filter._id && item.status === filter.status);
            if (delivery) applyUpdate(delivery, update);
            return { modifiedCount: delivery ? 1 : 0 };
        }),
        updateMany: jest.fn()
    };

    const User = {
        find: jest.fn((filter) => query(() => {
            const cursor = filter._id && filter._id.$gt;
            const beforeEnqueue = !filter.$or ||
                student.createdAt <= filter.$or[0].createdAt.$lte ||
                !student.createdAt;
            return student.role === filter.role &&
                student.email &&
                (!cursor || student._id > cursor) &&
                beforeEnqueue
                ? [{ _id: student._id }]
                : [];
        })),
        findById: jest.fn(() => ({
            select() { return this; },
            lean: async () => ({ email: student.email, name: student.name })
        }))
    };

    return { ClubEvent, ClubEventEmailDelivery, User, deliveries, event, now };
}

describe('club event email delivery', () => {
    test('delivers once per student and completes the queued event', async () => {
        const fixture = createMailerFixture();
        const sendEmail = jest.fn().mockResolvedValue(undefined);

        await runClubEventEmailJob({ ...fixture, sendEmail, now: fixture.now });
        expect(sendEmail).toHaveBeenCalledTimes(1);
        expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({
            to: 'student@example.edu',
            event: expect.objectContaining({ title: 'Campus Showcase' })
        }));
        expect(fixture.deliveries[0]).toEqual(expect.objectContaining({
            status: 'sent',
            studentId: 'student-1'
        }));
        expect(fixture.deliveries[0]).not.toHaveProperty('email');

        await runClubEventEmailJob({ ...fixture, sendEmail, now: new Date(fixture.now.getTime() + 60 * 1000) });
        expect(sendEmail).toHaveBeenCalledTimes(1);
        expect(fixture.event.emailNotificationStatus).toBe('sent');
    });

    test('records an SMTP failure without exposing the recipient in the log', async () => {
        const fixture = createMailerFixture();
        const sendEmail = jest.fn().mockRejectedValue(Object.assign(new Error('SMTP connection failed'), {
            code: 'ECONNECTION'
        }));
        const log = jest.spyOn(console, 'error').mockImplementation(() => {});

        await runClubEventEmailJob({ ...fixture, sendEmail, now: fixture.now });

        expect(fixture.deliveries[0]).toEqual(expect.objectContaining({
            status: 'failed',
            lastError: 'Email delivery failed (ECONNECTION)'
        }));
        expect(log).toHaveBeenCalledWith('Club event email delivery failed:', expect.objectContaining({
            eventId: 'event-1',
            studentId: 'student-1'
        }));
        expect(JSON.stringify(log.mock.calls)).not.toContain('student@example.edu');
        log.mockRestore();
    });
});
