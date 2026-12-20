function classesToAttend(present, absent) {
    const conducted = present + absent;
    if (!conducted || present / conducted >= 0.75) return 0;
    return Math.ceil((0.75 * conducted - present) / 0.25);
}

async function createAttendanceShortageNotifications({
    Attendance,
    Notification,
    subject,
    studentIds,
    now = new Date()
}) {
    const counts = await Attendance.aggregate([
        {
            $match: {
                subjectId: subject._id,
                studentId: { $in: studentIds },
                status: { $in: ['present', 'absent'] }
            }
        },
        {
            $group: {
                _id: { studentId: '$studentId', status: '$status' },
                count: { $sum: 1 }
            }
        }
    ]);

    const byStudent = new Map();
    for (const item of counts) {
        const studentId = String(item._id.studentId);
        const totals = byStudent.get(studentId) || { present: 0, absent: 0 };
        totals[item._id.status] = item.count;
        byStudent.set(studentId, totals);
    }

    const month = now.toISOString().slice(0, 7);
    const operations = [];
    for (const studentId of studentIds) {
        const totals = byStudent.get(String(studentId)) || { present: 0, absent: 0 };
        const conducted = totals.present + totals.absent;
        if (!conducted || totals.present / conducted >= 0.75) continue;

        const required = classesToAttend(totals.present, totals.absent);
        const id = String(studentId);
        const dedupeKey = `attendance-shortage:${subject._id}:${id}:${month}`;
        operations.push({
            updateOne: {
                filter: { userId: studentId, dedupeKey },
                update: {
                    $setOnInsert: {
                        userId: studentId,
                        category: 'attendance',
                        title: `Attendance below 75%: ${subject.name}`,
                        body: `Your attendance is ${(totals.present / conducted * 100).toFixed(1)}%. Attend the next ${required} consecutive classes in this subject to reach 75%.`,
                        relatedType: 'subject',
                        relatedId: subject._id,
                        dedupeKey
                    }
                },
                upsert: true
            }
        });
    }

    if (operations.length) await Notification.bulkWrite(operations, { ordered: false });
    return operations.length;
}

module.exports = {
    classesToAttend,
    createAttendanceShortageNotifications
};
