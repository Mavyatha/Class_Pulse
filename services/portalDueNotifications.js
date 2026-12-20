const { studentRosterFilter } = require('./portalAccess');

const BATCH_SIZE = 500;

async function writeNotificationBatch(Notification, operations) {
    if (operations.length) {
        await Notification.bulkWrite([...operations], { ordered: false });
    }
    operations.length = 0;
}

function notificationOperation(notification) {
    return {
        updateOne: {
            filter: { userId: notification.userId, dedupeKey: notification.dedupeKey },
            update: { $setOnInsert: notification },
            upsert: true
        }
    };
}

async function notifyAssignmentDeadlines({ Assignment, User, Notification, now }) {
    const deadline = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const assignments = Assignment.find({
        published: true,
        dueAt: { $gt: now, $lte: deadline }
    })
        .populate('subjectId', 'name department year semester section')
        .lean()
        .cursor();
    const operations = [];

    for await (const assignment of assignments) {
        if (!assignment.subjectId) continue;
        const recipients = User.find(studentRosterFilter(assignment.subjectId))
            .select('_id')
            .lean()
            .cursor();
        const dueLabel = new Date(assignment.dueAt).toLocaleString();
        for await (const recipient of recipients) {
            operations.push(notificationOperation({
                userId: recipient._id,
                category: 'assignment',
                title: `Assignment due soon: ${assignment.title}`,
                body: `${assignment.subjectId.name} is due ${dueLabel}.`,
                relatedType: 'assignment',
                relatedId: assignment._id,
                dedupeKey: `assignment:${assignment._id}:${new Date(assignment.dueAt).toISOString()}`
            }));
            if (operations.length >= BATCH_SIZE) await writeNotificationBatch(Notification, operations);
        }
    }

    await writeNotificationBatch(Notification, operations);
}

async function notifyFeeDeadlines({ Fee, Notification, now }) {
    const deadline = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const fees = Fee.find({
        dueAt: { $gt: now, $lte: deadline },
        $expr: { $lt: ['$paidAmount', '$totalAmount'] }
    }).select('_id studentId semester currency totalAmount paidAmount dueAt').lean().cursor();
    const operations = [];

    for await (const fee of fees) {
        const pending = Math.max(0, fee.totalAmount - (fee.paidAmount || 0));
        operations.push(notificationOperation({
            userId: fee.studentId,
            category: 'fee',
            title: `Fee due soon: semester ${fee.semester}`,
            body: `${fee.currency} ${pending.toFixed(2)} is due ${new Date(fee.dueAt).toLocaleString()}.`,
            relatedType: 'fee',
            relatedId: fee._id,
            dedupeKey: `fee:${fee._id}:${new Date(fee.dueAt).toISOString()}`
        }));
        if (operations.length >= BATCH_SIZE) await writeNotificationBatch(Notification, operations);
    }

    await writeNotificationBatch(Notification, operations);
}

async function runPortalDueNotificationJob({ Assignment, Fee, User, Notification, now = new Date() }) {
    await notifyAssignmentDeadlines({ Assignment, User, Notification, now });
    await notifyFeeDeadlines({ Fee, Notification, now });
}

module.exports = {
    runPortalDueNotificationJob
};
