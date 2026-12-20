const crypto = require('crypto');

const RECIPIENT_BATCH_SIZE = 100;
const DELIVERY_CONCURRENCY = 20;
const EVENT_LOCK_MS = 5 * 60 * 1000;

function errorSummary(error) {
    const code = error && typeof error.code === 'string' &&
        /^[A-Z0-9_-]{1,30}$/.test(error.code)
        ? error.code
        : '';
    return code ? `Email delivery failed (${code})` : 'Email delivery failed';
}

async function deliverPendingBatch({
    event,
    token,
    ClubEvent,
    ClubEventEmailDelivery,
    User,
    sendEmail,
    deliveryMode = 'smtp',
    now
}) {
    const deliveries = await ClubEventEmailDelivery.find({
        eventId: event._id,
        status: 'pending'
    }).sort({ createdAt: 1 }).limit(RECIPIENT_BATCH_SIZE).lean();
    if (!deliveries.length) return 0;

    let completed = 0;
    for (let offset = 0; offset < deliveries.length; offset += DELIVERY_CONCURRENCY) {
        const batch = deliveries.slice(offset, offset + DELIVERY_CONCURRENCY);
        await Promise.all(batch.map(async delivery => {
            const claimed = await ClubEventEmailDelivery.findOneAndUpdate(
                { _id: delivery._id, status: 'pending' },
                { $set: { status: 'sending', deliveryMode }, $inc: { attempts: 1 } },
                { returnDocument: 'after' }
            );
            if (!claimed) return;

            try {
                const recipient = await User.findById(delivery.studentId).select('email name').lean();
                if (!recipient || !recipient.email) {
                    throw new Error('Student account no longer has a deliverable email address');
                }
                await sendEmail({
                    to: recipient.email,
                    studentName: recipient.name,
                    event: {
                        title: event.title,
                        description: event.description,
                        startsAt: event.startsAt,
                        venue: event.venue,
                        registrationDeadline: event.registrationDeadline,
                        registrationLink: event.registrationLink
                    }
                });
                const deliveryUpdate = await ClubEventEmailDelivery.updateOne(
                    { _id: claimed._id, status: 'sending' },
                    { $set: { status: 'sent', deliveryMode, sentAt: now, lastError: '' } }
                );
                if (deliveryUpdate.modifiedCount) {
                    await ClubEvent.updateOne(
                        { _id: event._id, emailLockToken: token },
                        { $inc: { emailSentCount: 1 } }
                    );
                }
            } catch (error) {
                const summary = errorSummary(error);
                const deliveryUpdate = await ClubEventEmailDelivery.updateOne(
                    { _id: claimed._id, status: 'sending' },
                    { $set: { status: 'failed', deliveryMode, lastError: summary } }
                );
                if (deliveryUpdate.modifiedCount) {
                    await ClubEvent.updateOne(
                        { _id: event._id, emailLockToken: token },
                        { $inc: { emailFailedCount: 1 } }
                    );
                }
                console.error('Club event email delivery failed:', {
                    eventId: String(event._id),
                    studentId: String(delivery.studentId),
                    error: summary
                });
            }
            completed += 1;
        }));
    }
    return completed;
}

async function runEvent({
    event,
    token,
    ClubEvent,
    ClubEventEmailDelivery,
    User,
    sendEmail,
    deliveryMode,
    now
}) {
    const activeEvent = await ClubEvent.findOne({
        _id: event._id,
        emailLockToken: token,
        status: 'published',
        deletedAt: null
    }).lean();
    if (!activeEvent) return;
    event = activeEvent;
    const staleBefore = new Date(now.getTime() - EVENT_LOCK_MS);
    const staleDeliveries = await ClubEventEmailDelivery.find({
        eventId: event._id,
        status: 'sending',
        updatedAt: { $lte: staleBefore }
    }).select('_id').lean();
    if (staleDeliveries.length) {
        const ids = staleDeliveries.map(delivery => delivery._id);
        const result = await ClubEventEmailDelivery.updateMany(
            { _id: { $in: ids }, status: 'sending' },
            { $set: { status: 'failed', lastError: 'Delivery outcome is unknown; automatic retry was withheld to avoid a duplicate email' } }
        );
        await ClubEvent.updateOne(
            { _id: event._id, emailLockToken: token },
            { $inc: { emailFailedCount: result.modifiedCount || 0 } }
        );
    }

    const pendingCount = await ClubEventEmailDelivery.countDocuments({
        eventId: event._id,
        status: 'pending'
    });
    if (pendingCount) {
        await deliverPendingBatch({
            event,
            token,
            ClubEvent,
            ClubEventEmailDelivery,
            User,
            sendEmail,
            deliveryMode,
            now
        });
        return;
    }

    const userFilter = {
        role: 'student',
        email: { $type: 'string', $ne: '' },
        _id: event.emailCursorId ? { $gt: event.emailCursorId } : { $exists: true }
    };
    if (event.emailEnqueuedAt) {
        userFilter.$or = [
            { createdAt: { $lte: event.emailEnqueuedAt } },
            { createdAt: { $exists: false } }
        ];
    }
    const students = await User.find(userFilter)
        .select('_id')
        .sort({ _id: 1 })
        .limit(RECIPIENT_BATCH_SIZE)
        .lean();

    if (students.length) {
        const operations = students.map(student => ({
            updateOne: {
                filter: { eventId: event._id, studentId: student._id },
                update: { $setOnInsert: { eventId: event._id, studentId: student._id, status: 'pending' } },
                upsert: true
            }
        }));
        const result = await ClubEventEmailDelivery.bulkWrite(operations, { ordered: false });
        await ClubEvent.updateOne(
            { _id: event._id, emailLockToken: token },
            {
                $set: { emailCursorId: students[students.length - 1]._id },
                $inc: { emailRecipientCount: result.upsertedCount || 0 }
            }
        );
        const updatedEvent = await ClubEvent.findOne({
            _id: event._id,
            emailLockToken: token,
            deletedAt: null,
            status: 'published'
        }).lean();
        if (updatedEvent) {
            await deliverPendingBatch({
                event: updatedEvent,
                token,
                ClubEvent,
                ClubEventEmailDelivery,
                User,
                sendEmail,
                deliveryMode,
                now
            });
        }
        return;
    }

    const inFlight = await ClubEventEmailDelivery.countDocuments({
        eventId: event._id,
        status: 'sending'
    });
    if (inFlight) return;
    const latest = await ClubEvent.findOne({
        _id: event._id,
        emailLockToken: token,
        deletedAt: null,
        status: 'published'
    }).select('emailFailedCount');
    if (!latest) return;
    latest.emailNotificationStatus = latest.emailFailedCount ? 'sent_with_failures' : 'sent';
    latest.emailCompletedAt = now;
    latest.emailLockToken = '';
    latest.emailLockUntil = null;
    await latest.save();
}

async function runClubEventEmailJob({
    ClubEvent,
    ClubEventEmailDelivery,
    User,
    sendEmail,
    deliveryMode = 'smtp',
    now = new Date()
}) {
    if (typeof sendEmail !== 'function') {
        throw new TypeError('An event email sender must be provided');
    }
    const summary = { eventsClaimed: 0, deliveriesSent: 0, deliveriesFailed: 0 };
    const candidates = await ClubEvent.find({
        status: 'published',
        deletedAt: null,
        emailNotificationStatus: { $in: ['queued', 'processing'] },
        $or: [{ emailLockUntil: null }, { emailLockUntil: { $lte: now } }]
    }).select('_id').sort({ createdAt: 1 }).limit(10).lean();

    for (const candidate of candidates) {
        const token = crypto.randomUUID();
        const event = await ClubEvent.findOneAndUpdate(
            {
                _id: candidate._id,
                status: 'published',
                deletedAt: null,
                emailNotificationStatus: { $in: ['queued', 'processing'] },
                $or: [{ emailLockUntil: null }, { emailLockUntil: { $lte: now } }]
            },
            {
                $set: {
                    emailNotificationStatus: 'processing',
                    emailLockToken: token,
                    emailLockUntil: new Date(now.getTime() + EVENT_LOCK_MS)
                }
            },
            { returnDocument: 'after' }
        );
        if (!event) continue;
        summary.eventsClaimed += 1;
        try {
            await runEvent({
                event,
                token,
                ClubEvent,
                ClubEventEmailDelivery,
                User,
                sendEmail,
                deliveryMode,
                now
            });
        } catch (error) {
            console.error('Club event email job error:', {
                eventId: String(event._id),
                error: errorSummary(error)
            });
            await ClubEvent.updateOne(
                { _id: event._id, emailLockToken: token },
                { $set: { emailNotificationStatus: 'queued', emailLockToken: '', emailLockUntil: null } }
            );
        }
        await ClubEvent.updateOne(
            { _id: event._id, emailLockToken: token },
            { $set: { emailLockToken: '', emailLockUntil: null } }
        );
        const counts = await ClubEvent.findById(event._id).select('emailSentCount emailFailedCount').lean();
        if (counts) {
            summary.deliveriesSent += counts.emailSentCount;
            summary.deliveriesFailed += counts.emailFailedCount;
        }
    }
    return summary;
}

module.exports = {
    runClubEventEmailJob
};
