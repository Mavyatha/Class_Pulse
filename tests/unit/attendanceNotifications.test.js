const {
    classesToAttend,
    createAttendanceShortageNotifications
} = require('../../services/attendanceNotifications');

describe('attendance shortage notifications', () => {
    test('alerts only students below 75 percent and calculates their recovery target', async () => {
        const studentBelowThreshold = '507f1f77bcf86cd799439011';
        const studentAboveThreshold = '507f1f77bcf86cd799439012';
        const subject = { _id: '507f1f77bcf86cd799439013', name: 'Database Systems' };
        const Attendance = {
            aggregate: jest.fn().mockResolvedValue([
                { _id: { studentId: studentBelowThreshold, status: 'present' }, count: 3 },
                { _id: { studentId: studentBelowThreshold, status: 'absent' }, count: 2 },
                { _id: { studentId: studentAboveThreshold, status: 'present' }, count: 4 },
                { _id: { studentId: studentAboveThreshold, status: 'absent' }, count: 1 }
            ])
        };
        const Notification = { bulkWrite: jest.fn().mockResolvedValue({}) };

        const created = await createAttendanceShortageNotifications({
            Attendance,
            Notification,
            subject,
            studentIds: [studentBelowThreshold, studentAboveThreshold],
            now: new Date('2026-03-01T10:00:00.000Z')
        });

        expect(created).toBe(1);
        expect(classesToAttend(3, 2)).toBe(3);
        const operation = Notification.bulkWrite.mock.calls[0][0][0].updateOne;
        expect(operation.filter).toEqual(expect.objectContaining({
            userId: studentBelowThreshold,
            dedupeKey: expect.stringContaining('2026-03')
        }));
        expect(operation.update.$setOnInsert.body).toContain('Attend the next 3 consecutive classes');
    });
});
