function sameId(left, right) {
    return String(left) === String(right);
}

async function findManageableSubject({ User, Subject, userId, subjectId }) {
    const user = await User.findById(userId).select('role');
    if (!user) return { error: 'Please login first', status: 401 };
    const subject = await Subject.findById(subjectId);
    if (!subject) return { error: 'Subject not found', status: 404 };

    const role = user.role || 'student';
    const managesSubject = role === 'admin' ||
        (role === 'faculty' && subject.facultyIds.some(id => sameId(id, userId)));
    if (!managesSubject) {
        return { error: 'You do not have permission to manage this subject', status: 403 };
    }

    return { subject, role };
}

function studentRosterFilter(subject) {
    const filter = {
        role: 'student',
        department: subject.department
    };
    if (subject.year) filter.year = subject.year;
    if (subject.semester) filter.semester = subject.semester;
    if (subject.section) filter.section = subject.section;
    return filter;
}

module.exports = { findManageableSubject, studentRosterFilter };
