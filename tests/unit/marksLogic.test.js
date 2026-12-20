const {
    calculateGrade,
    validateMark
} = require('../../routes/marks');

describe('marks and configurable grading rules', () => {
    test('uses the configured grade thresholds rather than fixed letter grades', () => {
        const scheme = {
            grades: [
                { grade: 'Pass+', minimumPercentage: 50, gradePoints: 5 },
                { grade: 'Distinction', minimumPercentage: 80, gradePoints: 9 }
            ]
        };
        expect(calculateGrade(82, scheme)).toEqual({ grade: 'Distinction', points: 9 });
        expect(calculateGrade(60, scheme)).toEqual({ grade: 'Pass+', points: 5 });
        expect(calculateGrade(49, scheme)).toBeNull();
        expect(calculateGrade(82, null)).toBeNull();
    });

    test('rejects invalid mark records and accepts a bounded record', () => {
        const record = {
            studentId: '507f1f77bcf86cd799439011',
            subjectId: '507f191e810c19729de860ea',
            semester: '5',
            category: 'sessional1',
            label: 'Test 1',
            obtained: 18,
            maximum: 20,
            published: false
        };
        expect(validateMark(record)).toBe(true);
        expect(validateMark({ ...record, obtained: 21 })).toBe(false);
    });
});
