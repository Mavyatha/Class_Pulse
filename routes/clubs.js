const express = require('express');
const mongoose = require('mongoose');
const { createRequireRole } = require('../auth/authorization');
const { isTransactionUnsupported, TRANSACTIONS_REQUIRED_MESSAGE } = require('../services/transactions');

const MAX_LIST_SIZE = 500;

function normalizeText(value, maxLength) {
    return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

function isHttpUrl(value) {
    if (!value) return true;
    try {
        const url = new URL(value);
        return (url.protocol === 'https:' || url.protocol === 'http:') &&
            !url.username && !url.password;
    } catch {
        return false;
    }
}

function parseDate(value) {
    if (typeof value !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) {
        return null;
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    const [year, month, day] = value.slice(0, 10).split('-').map(Number);
    const calendarDate = new Date(Date.UTC(year, month - 1, day));
    if (calendarDate.getUTCFullYear() !== year ||
        calendarDate.getUTCMonth() !== month - 1 ||
        calendarDate.getUTCDate() !== day) {
        return null;
    }
    return date;
}

function objectId(value) {
    return mongoose.isValidObjectId(value);
}

function duplicateKey(error) {
    return error && error.code === 11000;
}

function eventValues(body, { partial = false, currentStatus = 'draft' } = {}) {
    const values = {};
    const fields = [
        ['title', 160],
        ['description', 10000],
        ['venue', 200]
    ];
    for (const [field, maxLength] of fields) {
        if (body[field] !== undefined &&
            (typeof body[field] !== 'string' || body[field].length > maxLength)) {
            return { error: `${field} must be text within the allowed length` };
        }
        if (body[field] !== undefined || !partial) {
            values[field] = normalizeText(body[field], maxLength);
            if (!values[field]) return { error: `${field} is required` };
        }
    }

    for (const field of ['startsAt', 'registrationDeadline']) {
        if (body[field] !== undefined || !partial) {
            values[field] = parseDate(body[field]);
            if (!values[field]) return { error: `A valid ${field} date is required` };
        }
    }
    const startsAt = values.startsAt || body.startsAt;
    const deadline = values.registrationDeadline || body.registrationDeadline;
    if (startsAt && deadline && new Date(deadline) > new Date(startsAt)) {
        return { error: 'Registration deadline must be before the event date and time' };
    }

    if (body.capacity !== undefined || !partial) {
        if (body.capacity === null || body.capacity === '') {
            values.capacity = null;
        } else {
            const capacity = Number(body.capacity);
            if (!Number.isSafeInteger(capacity) || capacity < 1 || capacity > 100000) {
                return { error: 'Capacity must be a whole number between 1 and 100000, or empty' };
            }
            values.capacity = capacity;
        }
    }
    if (body.registrationLink !== undefined || !partial) {
        values.registrationLink = normalizeText(body.registrationLink, 2048);
        if (!isHttpUrl(values.registrationLink)) {
            return { error: 'Registration link must be a valid HTTP or HTTPS URL' };
        }
    }

    if (body.status !== undefined) {
        if (!['draft', 'published'].includes(body.status)) {
            return { error: 'Event status must be draft or published' };
        }
        if (currentStatus === 'published' && body.status !== 'published') {
            return { error: 'Published events cannot be moved back to draft' };
        }
        values.status = body.status;
    }
    return { values };
}

function createClubRouter({
    User,
    Club,
    ClubMembership,
    ClubEvent,
    ClubEventRegistration,
    requireLogin
}) {
    const router = express.Router();
    const requireStudent = createRequireRole(User, 'student');
    const requireManager = createRequireRole(User, 'admin', 'clubCoordinator');
    router.use(requireLogin);

    async function currentUser(req) {
        return User.findById(req.session.userId).select('role name');
    }

    async function canManageClub(req, club) {
        if (!club) return false;
        const user = await currentUser(req);
        return Boolean(user && (
            user.role === 'admin' ||
            (user.role === 'clubCoordinator' &&
                String(club.coordinatorId) === String(user._id))
        ));
    }

    async function eventForManager(req, eventId) {
        if (!objectId(eventId)) return { error: 'Invalid event ID', status: 400 };
        const event = await ClubEvent.findOne({ _id: eventId, deletedAt: null });
        if (!event) return { error: 'Event not found', status: 404 };
        const club = await Club.findById(event.clubId).select('coordinatorId');
        if (!await canManageClub(req, club)) {
            return { error: 'You do not manage this event', status: 403 };
        }
        return { event, club };
    }

    async function clubCounts(clubIds, includeDraftEvents = false) {
        const eventFilter = { clubId: { $in: clubIds }, deletedAt: null };
        if (!includeDraftEvents) eventFilter.status = 'published';
        const [membershipRows, eventRows] = await Promise.all([
            ClubMembership.aggregate([
                { $match: { clubId: { $in: clubIds }, active: true } },
                { $group: { _id: '$clubId', count: { $sum: 1 } } }
            ]),
            ClubEvent.aggregate([
                { $match: eventFilter },
                { $group: { _id: '$clubId', count: { $sum: 1 } } }
            ])
        ]);
        return {
            members: new Map(membershipRows.map(row => [String(row._id), row.count])),
            events: new Map(eventRows.map(row => [String(row._id), row.count]))
        };
    }

    router.get('/', async (req, res) => {
        try {
            const clubs = await Club.find({ active: true })
                .populate('coordinatorId', 'name')
                .sort({ name: 1 })
                .limit(MAX_LIST_SIZE)
                .lean();
            const user = await currentUser(req);
            const ids = clubs.map(club => club._id);
            const [counts, memberships] = await Promise.all([
                clubCounts(ids),
                user && user.role === 'student'
                    ? ClubMembership.find({
                        clubId: { $in: ids },
                        studentId: user._id,
                        active: true
                    }).select('clubId').lean()
                    : []
            ]);
            const memberClubIds = new Set(memberships.map(item => String(item.clubId)));
            return res.json(clubs.map(club => ({
                id: String(club._id),
                name: club.name,
                description: club.description,
                logoUrl: club.logoUrl,
                coordinator: club.coordinatorId ? { name: club.coordinatorId.name } : null,
                memberCount: counts.members.get(String(club._id)) || 0,
                eventCount: counts.events.get(String(club._id)) || 0,
                isMember: memberClubIds.has(String(club._id))
            })));
        } catch (error) {
            console.error('Club list error:', error);
            return res.status(500).json({ error: 'Unable to load clubs right now' });
        }
    });

    router.get('/managed', requireManager, async (req, res) => {
        try {
            const user = await currentUser(req);
            const filter = user.role === 'admin' ? { active: true } : {
                coordinatorId: user._id,
                active: true
            };
            const clubs = await Club.find(filter)
                .populate('coordinatorId', 'name')
                .sort({ name: 1 })
                .limit(MAX_LIST_SIZE)
                .lean();
            const counts = await clubCounts(clubs.map(club => club._id), true);
            return res.json(clubs.map(club => ({
                id: String(club._id),
                name: club.name,
                description: club.description,
                logoUrl: club.logoUrl,
                coordinator: club.coordinatorId ? { name: club.coordinatorId.name } : null,
                coordinatorId: String(club.coordinatorId?._id || club.coordinatorId),
                memberCount: counts.members.get(String(club._id)) || 0,
                eventCount: counts.events.get(String(club._id)) || 0
            })));
        } catch (error) {
            console.error('Managed club list error:', error);
            return res.status(500).json({ error: 'Unable to load managed clubs right now' });
        }
    });

    router.post('/', requireManager, async (req, res) => {
        const body = req.body || {};
        if ((body.name !== undefined &&
                (typeof body.name !== 'string' || body.name.trim().length > 120)) ||
            (body.description !== undefined &&
                (typeof body.description !== 'string' || body.description.trim().length > 5000)) ||
            (body.logoUrl !== undefined &&
                (typeof body.logoUrl !== 'string' || body.logoUrl.trim().length > 2048))) {
            return res.status(400).json({ error: 'Club fields must be text within the allowed lengths' });
        }
        const name = normalizeText(body.name, 120);
        const description = normalizeText(body.description, 5000);
        const logoUrl = normalizeText(body.logoUrl, 2048);
        if (!name || !description || !isHttpUrl(logoUrl)) {
            return res.status(400).json({ error: 'Provide a club name, description, and valid HTTP or HTTPS logo URL' });
        }
        try {
            const user = await currentUser(req);
            let coordinatorId = user._id;
            if (user.role === 'admin' && body.coordinatorId) {
                if (!objectId(body.coordinatorId)) {
                    return res.status(400).json({ error: 'Choose a valid club coordinator' });
                }
                const coordinator = await User.findById(body.coordinatorId).select('role');
                if (!coordinator || !['clubCoordinator', 'admin'].includes(coordinator.role)) {
                    return res.status(400).json({ error: 'Club coordinator must have the coordinator or administrator role' });
                }
                coordinatorId = coordinator._id;
            }
            const club = await Club.create({
                name,
                description,
                logoUrl,
                coordinatorId,
                createdBy: user._id
            });
            return res.status(201).json({ id: String(club._id), name: club.name });
        } catch (error) {
            if (duplicateKey(error)) {
                return res.status(409).json({ error: 'A club with that name already exists' });
            }
            console.error('Club creation error:', error);
            return res.status(500).json({ error: 'Unable to create this club right now' });
        }
    });

    router.patch('/:clubId', requireManager, async (req, res) => {
        if (!objectId(req.params.clubId)) {
            return res.status(400).json({ error: 'Invalid club ID' });
        }
        try {
            const club = await Club.findById(req.params.clubId);
            if (!club) return res.status(404).json({ error: 'Club not found' });
            if (!await canManageClub(req, club)) {
                return res.status(403).json({ error: 'You do not manage this club' });
            }
            const body = req.body || {};
            const updates = {};
            if (body.name !== undefined) {
                if (typeof body.name !== 'string' || body.name.trim().length > 120) {
                    return res.status(400).json({ error: 'Club name must be text within 120 characters' });
                }
                updates.name = normalizeText(body.name, 120);
                if (!updates.name) return res.status(400).json({ error: 'Club name is required' });
            }
            if (body.description !== undefined) {
                if (typeof body.description !== 'string' || body.description.trim().length > 5000) {
                    return res.status(400).json({ error: 'Club description must be text within 5000 characters' });
                }
                updates.description = normalizeText(body.description, 5000);
                if (!updates.description) return res.status(400).json({ error: 'Club description is required' });
            }
            if (body.logoUrl !== undefined) {
                if (typeof body.logoUrl !== 'string' || body.logoUrl.trim().length > 2048) {
                    return res.status(400).json({ error: 'Logo URL must be text within 2048 characters' });
                }
                updates.logoUrl = normalizeText(body.logoUrl, 2048);
                if (!isHttpUrl(updates.logoUrl)) {
                    return res.status(400).json({ error: 'Logo URL must use HTTP or HTTPS' });
                }
            }
            if (body.active !== undefined) {
                if (typeof body.active !== 'boolean') {
                    return res.status(400).json({ error: 'Club active status must be true or false' });
                }
                updates.active = body.active;
            }
            if (req.userRole === 'admin') {
                if (body.coordinatorId !== undefined) {
                    if (!objectId(body.coordinatorId)) {
                        return res.status(400).json({ error: 'Choose a valid club coordinator' });
                    }
                    const coordinator = await User.findById(body.coordinatorId).select('role');
                    if (!coordinator || !['clubCoordinator', 'admin'].includes(coordinator.role)) {
                        return res.status(400).json({ error: 'Club coordinator must have the coordinator or administrator role' });
                    }
                    updates.coordinatorId = coordinator._id;
                }
            } else if (body.coordinatorId !== undefined) {
                return res.status(403).json({ error: 'Only administrators can reassign club coordinators' });
            }
            Object.assign(club, updates);
            await club.save();
            return res.json({ success: true });
        } catch (error) {
            if (duplicateKey(error)) {
                return res.status(409).json({ error: 'A club with that name already exists' });
            }
            console.error('Club update error:', error);
            return res.status(500).json({ error: 'Unable to update this club right now' });
        }
    });

    router.delete('/:clubId', requireManager, async (req, res) => {
        if (!objectId(req.params.clubId)) {
            return res.status(400).json({ error: 'Invalid club ID' });
        }
        try {
            const club = await Club.findById(req.params.clubId);
            if (!club) return res.status(404).json({ error: 'Club not found' });
            if (!await canManageClub(req, club)) {
                return res.status(403).json({ error: 'You do not manage this club' });
            }
            // Block archiving while upcoming events (and therefore live registrations) still depend on this club.
            const upcomingEventIds = await ClubEvent.find({
                clubId: club._id,
                deletedAt: null,
                startsAt: { $gt: new Date() }
            }).distinct('_id');
            if (upcomingEventIds.length) {
                const activeRegistrations = await ClubEventRegistration.countDocuments({
                    eventId: { $in: upcomingEventIds },
                    status: 'registered'
                });
                return res.status(409).json({
                    error: activeRegistrations
                        ? 'Cancel or delete upcoming events with active registrations before archiving this club'
                        : 'Delete or complete upcoming events before archiving this club'
                });
            }
            club.active = false;
            await club.save();
            return res.json({ success: true });
        } catch (error) {
            console.error('Club archive error:', error);
            return res.status(500).json({ error: 'Unable to archive this club right now' });
        }
    });

    router.post('/:clubId/membership', requireStudent, async (req, res) => {
        if (!objectId(req.params.clubId)) {
            return res.status(400).json({ error: 'Invalid club ID' });
        }
        try {
            const club = await Club.findOne({ _id: req.params.clubId, active: true }).select('_id');
            if (!club) return res.status(404).json({ error: 'Club not found' });
            await ClubMembership.findOneAndUpdate(
                { clubId: club._id, studentId: req.session.userId },
                { $set: { active: true, joinedAt: new Date() } },
                { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true, runValidators: true }
            );
            return res.json({ success: true, isMember: true });
        } catch (error) {
            if (duplicateKey(error)) {
                try {
                    await ClubMembership.updateOne(
                        { clubId: req.params.clubId, studentId: req.session.userId },
                        { $set: { active: true, joinedAt: new Date() } }
                    );
                    return res.json({ success: true, isMember: true });
                } catch (recoveryError) {
                    console.error('Club membership recovery error:', recoveryError);
                    return res.status(500).json({ error: 'Unable to join this club right now' });
                }
            }
            console.error('Club membership update error:', error);
            return res.status(500).json({ error: 'Unable to join this club right now' });
        }
    });

    router.delete('/:clubId/membership', requireStudent, async (req, res) => {
        if (!objectId(req.params.clubId)) {
            return res.status(400).json({ error: 'Invalid club ID' });
        }
        try {
            await ClubMembership.updateOne(
                { clubId: req.params.clubId, studentId: req.session.userId, active: true },
                { $set: { active: false } }
            );
            return res.json({ success: true, isMember: false });
        } catch (error) {
            console.error('Club membership removal error:', error);
            return res.status(500).json({ error: 'Unable to leave this club right now' });
        }
    });

    router.get('/events/mine', requireStudent, async (req, res) => {
        try {
            const registrations = await ClubEventRegistration.find({ studentId: req.session.userId })
                .sort({ registeredAt: -1 })
                .limit(MAX_LIST_SIZE)
                .populate({
                    path: 'eventId',
                    select: 'clubId title description startsAt venue registrationDeadline capacity registrationLink status deletedAt',
                    populate: { path: 'clubId', select: 'name' }
                })
                .lean();
            return res.json(registrations.filter(item => item.eventId).map(item => ({
                id: String(item._id),
                status: item.status,
                attendedAt: item.attendedAt,
                registeredAt: item.registeredAt,
                event: {
                    id: String(item.eventId._id),
                    title: item.eventId.title,
                    description: item.eventId.description,
                    startsAt: item.eventId.startsAt,
                    venue: item.eventId.venue,
                    registrationDeadline: item.eventId.registrationDeadline,
                    capacity: item.eventId.capacity,
                    registrationLink: item.eventId.registrationLink,
                    status: item.eventId.status,
                    deleted: Boolean(item.eventId.deletedAt),
                    club: item.eventId.clubId ? { name: item.eventId.clubId.name } : null
                }
            })));
        } catch (error) {
            console.error('Student event history error:', error);
            return res.status(500).json({ error: 'Unable to load your event history right now' });
        }
    });

    router.get('/events', async (req, res) => {
        if (req.query.clubId !== undefined && !objectId(req.query.clubId)) {
            return res.status(400).json({ error: 'Invalid club ID' });
        }
        try {
            const user = await currentUser(req);
            let filter = { deletedAt: null };
            if (user.role === 'admin') {
                if (req.query.clubId) filter.clubId = req.query.clubId;
            } else if (user.role === 'clubCoordinator') {
                const ownedClubs = await Club.find({ coordinatorId: user._id }).select('_id').lean();
                const visibility = [{ status: 'published' }, { clubId: { $in: ownedClubs.map(club => club._id) } }];
                filter.$or = visibility;
                if (req.query.clubId) filter.clubId = req.query.clubId;
            } else {
                filter.status = 'published';
                if (req.query.clubId) filter.clubId = req.query.clubId;
            }
            const events = await ClubEvent.find(filter)
                .populate('clubId', 'name coordinatorId')
                .sort({ startsAt: 1 })
                .limit(MAX_LIST_SIZE)
                .lean();
            const eventIds = events.map(event => event._id);
            const [registrations, counts] = await Promise.all([
                ClubEventRegistration.find({
                    eventId: { $in: eventIds },
                    studentId: req.session.userId
                }).select('eventId status').lean(),
                ClubEventRegistration.aggregate([
                    { $match: { eventId: { $in: eventIds }, status: 'registered' } },
                    { $group: { _id: '$eventId', count: { $sum: 1 } } }
                ])
            ]);
            const registrationByEvent = new Map(registrations.map(item => [String(item.eventId), item.status]));
            const registrationCounts = new Map(counts.map(item => [String(item._id), item.count]));
            return res.json(events.map(event => {
                const eventId = String(event._id);
                const output = {
                    id: eventId,
                    clubId: String(event.clubId._id),
                    clubName: event.clubId.name,
                    title: event.title,
                    description: event.description,
                    startsAt: event.startsAt,
                    venue: event.venue,
                    registrationDeadline: event.registrationDeadline,
                    capacity: event.capacity,
                    registrationLink: event.registrationLink,
                    status: event.status,
                    registeredCount: registrationCounts.get(eventId) || 0,
                    registrationStatus: registrationByEvent.get(eventId) || null
                };
                if (user.role === 'admin' ||
                    (user.role === 'clubCoordinator' && event.clubId &&
                        String(event.clubId.coordinatorId) === String(user._id))) {
                    output.emailDelivery = {
                        status: event.emailNotificationStatus,
                        recipients: event.emailRecipientCount,
                        sent: event.emailSentCount,
                        failed: event.emailFailedCount
                    };
                }
                return output;
            }));
        } catch (error) {
            console.error('Event list error:', error);
            return res.status(500).json({ error: 'Unable to load events right now' });
        }
    });

    router.post('/events', requireManager, async (req, res) => {
        const body = req.body || {};
        if (!objectId(body.clubId)) {
            return res.status(400).json({ error: 'Choose a valid club' });
        }
        const { values, error } = eventValues(body);
        if (error) return res.status(400).json({ error });
        try {
            const club = await Club.findOne({ _id: body.clubId, active: true });
            if (!club) return res.status(404).json({ error: 'Club not found' });
            if (!await canManageClub(req, club)) {
                return res.status(403).json({ error: 'You do not manage this club' });
            }
            const user = await currentUser(req);
            const status = values.status || 'draft';
            if (status === 'published' &&
                (values.startsAt <= new Date() || values.registrationDeadline <= new Date())) {
                return res.status(400).json({ error: 'Published events must have a future date and registration deadline' });
            }
            const event = await ClubEvent.create({
                ...values,
                status,
                emailNotificationStatus: status === 'published' ? 'queued' : 'not_queued',
                emailEnqueuedAt: status === 'published' ? new Date() : null,
                clubId: club._id,
                createdBy: user._id
            });
            return res.status(201).json({ id: String(event._id), status: event.status });
        } catch (createError) {
            console.error('Event creation error:', createError);
            return res.status(500).json({ error: 'Unable to create this event right now' });
        }
    });

    router.patch('/events/:eventId', requireManager, async (req, res) => {
        const result = await eventForManager(req, req.params.eventId).catch(error => {
            console.error('Event lookup error:', error);
            return { error: 'Unable to load this event right now', status: 500 };
        });
        if (result.error) return res.status(result.status).json({ error: result.error });
        const { event, club } = result;
        const { values, error } = eventValues(req.body || {}, {
            partial: true,
            currentStatus: event.status
        });
        if (error) return res.status(400).json({ error });
        const nextStartsAt = values.startsAt || event.startsAt;
        const nextDeadline = values.registrationDeadline || event.registrationDeadline;
        if (nextDeadline > nextStartsAt) {
            return res.status(400).json({ error: 'Registration deadline must be before the event date and time' });
        }
        const nextStatus = values.status || event.status;
        if (nextStatus === 'published' && event.status === 'draft' &&
            ((values.startsAt || event.startsAt) <= new Date() ||
                (values.registrationDeadline || event.registrationDeadline) <= new Date())) {
            return res.status(400).json({ error: 'Published events must have a future date and registration deadline' });
        }
        if (values.status === 'published' && event.status === 'draft') {
            values.emailNotificationStatus = 'queued';
            values.emailEnqueuedAt = new Date();
            values.emailCursorId = null;
            values.emailRecipientCount = 0;
            values.emailSentCount = 0;
            values.emailFailedCount = 0;
            values.emailCompletedAt = null;
        }
        Object.assign(event, values, { clubId: club._id });
        try {
            await event.save();
            return res.json({ success: true, status: event.status });
        } catch (saveError) {
            console.error('Event update error:', saveError);
            return res.status(500).json({ error: 'Unable to update this event right now' });
        }
    });

    router.delete('/events/:eventId', requireManager, async (req, res) => {
        const result = await eventForManager(req, req.params.eventId).catch(error => {
            console.error('Event lookup error:', error);
            return { error: 'Unable to load this event right now', status: 500 };
        });
        if (result.error) return res.status(result.status).json({ error: result.error });
        result.event.deletedAt = new Date();
        try {
            await result.event.save();
            return res.json({ success: true });
        } catch (error) {
            console.error('Event archive error:', error);
            return res.status(500).json({ error: 'Unable to delete this event right now' });
        }
    });

    router.post('/events/:eventId/registration', requireStudent, async (req, res) => {
        if (!objectId(req.params.eventId)) {
            return res.status(400).json({ error: 'Invalid event ID' });
        }
        let session;
        try {
            session = await mongoose.startSession();
            await session.withTransaction(async () => {
                const event = await ClubEvent.findOne({
                    _id: req.params.eventId,
                    status: 'published',
                    deletedAt: null
                }).session(session);
                if (!event) {
                    const error = new Error('This event is not available for registration');
                    error.status = 404;
                    throw error;
                }
                const now = new Date();
                if (event.registrationDeadline <= now || event.startsAt <= now) {
                    const error = new Error('Registration for this event has closed');
                    error.status = 409;
                    throw error;
                }
                const existing = await ClubEventRegistration.findOne({
                    eventId: event._id,
                    studentId: req.session.userId
                }).session(session);
                if (existing && existing.status === 'registered') {
                    const error = new Error('You are already registered for this event');
                    error.status = 409;
                    throw error;
                }
                const registrationCount = await ClubEventRegistration.countDocuments({
                    eventId: event._id,
                    status: 'registered'
                }).session(session);
                if (event.capacity !== null && registrationCount >= event.capacity) {
                    const error = new Error('This event has reached its registration capacity');
                    error.status = 409;
                    throw error;
                }
                await ClubEvent.updateOne(
                    { _id: event._id },
                    { $inc: { registrationCount: 1 } },
                    { session }
                );
                if (existing) {
                    existing.status = 'registered';
                    existing.registeredAt = now;
                    existing.attendedAt = null;
                    await existing.save({ session });
                } else {
                    await ClubEventRegistration.create([{
                        eventId: event._id,
                        studentId: req.session.userId,
                        status: 'registered',
                        registeredAt: now
                    }], { session });
                }
            });
            return res.status(201).json({ success: true, status: 'registered' });
        } catch (error) {
            if (error.status) return res.status(error.status).json({ error: error.message });
            if (duplicateKey(error)) {
                return res.status(409).json({ error: 'You are already registered for this event' });
            }
            if (isTransactionUnsupported(error)) {
                return res.status(503).json({ error: TRANSACTIONS_REQUIRED_MESSAGE });
            }
            console.error('Event registration error:', error);
            return res.status(500).json({ error: 'Unable to register for this event right now' });
        } finally {
            if (session) {
                try {
                    await session.endSession();
                } catch (error) {
                    console.error('Event registration session cleanup error:', error);
                }
            }
        }
    });

    router.delete('/events/:eventId/registration', requireStudent, async (req, res) => {
        if (!objectId(req.params.eventId)) {
            return res.status(400).json({ error: 'Invalid event ID' });
        }
        try {
            const session = await mongoose.startSession();
            try {
                await session.withTransaction(async () => {
                    const event = await ClubEvent.findOne({
                        _id: req.params.eventId,
                        status: 'published',
                        deletedAt: null
                    }).session(session);
                    if (!event) {
                        const error = new Error('Event not found');
                        error.status = 404;
                        throw error;
                    }
                    if (event.registrationDeadline <= new Date() || event.startsAt <= new Date()) {
                        const error = new Error('Registration can no longer be cancelled');
                        error.status = 409;
                        throw error;
                    }
                    const registration = await ClubEventRegistration.findOne({
                        eventId: event._id,
                        studentId: req.session.userId,
                        status: 'registered'
                    }).session(session);
                    if (registration) {
                        registration.status = 'cancelled';
                        registration.attendedAt = null;
                        await registration.save({ session });
                        await ClubEvent.updateOne(
                            { _id: event._id, registrationCount: { $gt: 0 } },
                            { $inc: { registrationCount: -1 } },
                            { session }
                        );
                    }
                });
            } finally {
                await session.endSession();
            }
            return res.json({ success: true, status: 'cancelled' });
        } catch (error) {
            if (error.status) return res.status(error.status).json({ error: error.message });
            if (isTransactionUnsupported(error)) {
                return res.status(503).json({ error: TRANSACTIONS_REQUIRED_MESSAGE });
            }
            console.error('Event registration cancellation error:', error);
            return res.status(500).json({ error: 'Unable to cancel this registration right now' });
        }
    });

    router.get('/events/:eventId/registrations', requireManager, async (req, res) => {
        const result = await eventForManager(req, req.params.eventId).catch(error => {
            console.error('Event lookup error:', error);
            return { error: 'Unable to load this event right now', status: 500 };
        });
        if (result.error) return res.status(result.status).json({ error: result.error });
        try {
            const registrations = await ClubEventRegistration.find({ eventId: result.event._id })
                .populate('studentId', 'name rollNumber department section')
                .sort({ registeredAt: 1 })
                .limit(MAX_LIST_SIZE)
                .lean();
            return res.json(registrations.map(item => ({
                id: String(item._id),
                student: item.studentId ? {
                    id: String(item.studentId._id),
                    name: item.studentId.name,
                    rollNumber: item.studentId.rollNumber,
                    department: item.studentId.department,
                    section: item.studentId.section
                } : null,
                status: item.status,
                attendedAt: item.attendedAt,
                registeredAt: item.registeredAt
            })));
        } catch (error) {
            console.error('Event registrations list error:', error);
            return res.status(500).json({ error: 'Unable to load event registrations right now' });
        }
    });

    router.patch('/events/:eventId/registrations/:studentId/attendance', requireManager, async (req, res) => {
        if (!objectId(req.params.studentId) || typeof req.body?.attended !== 'boolean') {
            return res.status(400).json({ error: 'Provide a valid student and attendance status' });
        }
        const result = await eventForManager(req, req.params.eventId).catch(error => {
            console.error('Event lookup error:', error);
            return { error: 'Unable to load this event right now', status: 500 };
        });
        if (result.error) return res.status(result.status).json({ error: result.error });
        try {
            const registration = await ClubEventRegistration.findOneAndUpdate(
                {
                    eventId: result.event._id,
                    studentId: req.params.studentId,
                    status: 'registered'
                },
                { $set: { attendedAt: req.body.attended ? new Date() : null } },
                { returnDocument: 'after' }
            );
            if (!registration) return res.status(404).json({ error: 'Registered student not found' });
            return res.json({ success: true, attendedAt: registration.attendedAt });
        } catch (error) {
            console.error('Event attendance update error:', error);
            return res.status(500).json({ error: 'Unable to update event attendance right now' });
        }
    });

    router.get('/:clubId/analytics', requireManager, async (req, res) => {
        if (!objectId(req.params.clubId)) {
            return res.status(400).json({ error: 'Invalid club ID' });
        }
        try {
            const club = await Club.findById(req.params.clubId).select('coordinatorId');
            if (!club) return res.status(404).json({ error: 'Club not found' });
            if (!await canManageClub(req, club)) {
                return res.status(403).json({ error: 'You do not manage this club' });
            }
            const eventIds = await ClubEvent.find({ clubId: club._id, deletedAt: null }).distinct('_id');
            const [totalMembers, totalEvents, registrations, participation] = await Promise.all([
                ClubMembership.countDocuments({ clubId: club._id, active: true }),
                ClubEvent.countDocuments({ clubId: club._id, deletedAt: null }),
                ClubEventRegistration.countDocuments({
                    eventId: { $in: eventIds },
                    status: 'registered'
                }),
                ClubEventRegistration.countDocuments({
                    eventId: { $in: eventIds },
                    status: 'registered',
                    attendedAt: { $ne: null }
                })
            ]);
            return res.json({
                totalMembers,
                totalEvents,
                eventRegistrations: registrations,
                eventParticipation: participation
            });
        } catch (error) {
            console.error('Club analytics error:', error);
            return res.status(500).json({ error: 'Unable to load club analytics right now' });
        }
    });

    return router;
}

module.exports = {
    createClubRouter,
    eventValues,
    isHttpUrl
};
