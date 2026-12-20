const { runPortalDueNotificationJob } = require('../../services/portalDueNotifications');

function cursorFor(records) {
    return {
        async *[Symbol.asyncIterator]() {
            for (const record of records) yield record;
        }
    };
}

describe('portal due notifications', () => {
    test('creates idempotent reminders for upcoming assignments and unpaid fees', async () => {
        const now = new Date('2026-03-01T10:00:00.000Z');
        const studentId = '507f1f77bcf86cd799439011';
        const assignment = {
            _id: '507f1f77bcf86cd799439012',
            title: 'Project report',
            dueAt: new Date('2026-03-01T22:00:00.000Z'),
            subjectId: {
                _id: '507f1f77bcf86cd799439013',
                name: 'Software Engineering',
                department: 'Engineering',
                year: '2',
                semester: '4',
                section: 'A'
            }
        };
        const fee = {
            _id: '507f1f77bcf86cd799439014',
            studentId,
            semester: '4',
            currency: 'USD',
            totalAmount: 500,
            paidAmount: 125,
            dueAt: new Date('2026-03-05T10:00:00.000Z')
        };
        const assignmentQuery = {
            populate: jest.fn().mockReturnThis(),
            lean: jest.fn().mockReturnThis(),
            cursor: jest.fn(() => cursorFor([assignment]))
        };
        const feeQuery = {
            select: jest.fn().mockReturnThis(),
            lean: jest.fn().mockReturnThis(),
            cursor: jest.fn(() => cursorFor([fee]))
        };
        const studentQuery = {
            select: jest.fn().mockReturnThis(),
            lean: jest.fn().mockReturnThis(),
            cursor: jest.fn(() => cursorFor([{ _id: studentId }]))
        };
        const Notification = { bulkWrite: jest.fn().mockResolvedValue({}) };

        await runPortalDueNotificationJob({
            Assignment: { find: jest.fn(() => assignmentQuery) },
            Fee: { find: jest.fn(() => feeQuery) },
            User: { find: jest.fn(() => studentQuery) },
            Notification,
            now
        });

        const notifications = Notification.bulkWrite.mock.calls
            .flatMap(([operations]) => operations)
            .map((operation) => operation.updateOne.update.$setOnInsert);
        expect(notifications).toEqual(expect.arrayContaining([
            expect.objectContaining({
                userId: studentId,
                category: 'assignment',
                relatedType: 'assignment',
                dedupeKey: expect.stringContaining('assignment:507f1f77bcf86cd799439012:')
            }),
            expect.objectContaining({
                userId: studentId,
                category: 'fee',
                relatedType: 'fee',
                body: expect.stringContaining('USD 375.00'),
                dedupeKey: expect.stringContaining('fee:507f1f77bcf86cd799439014:')
            })
        ]));
    });
});
