const {
    classesToAttend,
    getAttendanceRate
} = require('../../routes/attendance');

describe('attendance calculations', () => {
    test('calculates the 75 percent attendance target without counting excused classes', () => {
        expect(getAttendanceRate(2, 2)).toBe(50);
        expect(classesToAttend(2, 2)).toBe(4);
        expect(classesToAttend(8, 2)).toBe(0);
    });

    test('returns no percentage when no classes have been conducted', () => {
        expect(getAttendanceRate(0, 0)).toBeNull();
        expect(classesToAttend(0, 0)).toBe(0);
    });
});
