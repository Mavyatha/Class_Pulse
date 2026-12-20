const { isValidAssignment } = require('../../routes/assignments');

describe('assignment validation', () => {
    const assignment = {
        title: 'Lab report',
        description: 'Complete and submit the report.',
        dueAt: '2027-01-15T12:00:00.000Z',
        maximumMarks: 25,
        allowResubmission: false,
        published: true
    };

    test('accepts valid coursework and optional instructions', () => {
        expect(isValidAssignment(assignment)).toBe(true);
        expect(isValidAssignment({ ...assignment, instructions: 'Upload a PDF.' })).toBe(true);
    });

    test('rejects invalid deadlines and mark limits', () => {
        expect(isValidAssignment({ ...assignment, dueAt: 'soon' })).toBe(false);
        expect(isValidAssignment({ ...assignment, maximumMarks: 0 })).toBe(false);
        expect(isValidAssignment({ ...assignment, allowResubmission: 'yes' })).toBe(false);
    });
});
