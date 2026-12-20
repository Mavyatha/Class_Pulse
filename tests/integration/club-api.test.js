process.env.NODE_ENV = 'test';

const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const request = require('supertest');
const { assertTestDatabaseUri } = require('../../services/demoDatabase');
const {
    app,
    User,
    Club,
    ClubMembership,
    ClubEvent,
    ClubEventRegistration,
    ClubEventEmailDelivery
} = require('../../server');

const TEST_DB = process.env.MONGODB_TEST_URI;
const stamp = `${Date.now()}${Math.random().toString(16).slice(2, 8)}`;
const password = 'Test@1234';
const accounts = {
    coordinator: {
        name: 'Club Coordinator',
        rollNumber: `CLBC${stamp}`,
        email: `club.coordinator.${stamp}@example.invalid`,
        role: 'clubCoordinator'
    },
    otherCoordinator: {
        name: 'Other Club Coordinator',
        rollNumber: `CLBC2${stamp}`,
        email: `club.coordinator.other.${stamp}@example.invalid`,
        role: 'clubCoordinator'
    },
    administrator: {
        name: 'Club Administrator',
        rollNumber: `CLBA${stamp}`,
        email: `club.admin.${stamp}@example.invalid`,
        role: 'admin'
    },
    firstStudent: {
        name: 'Club Student One',
        rollNumber: `CLBS1${stamp}`,
        email: `club.student.one.${stamp}@example.invalid`,
        role: 'student'
    },
    secondStudent: {
        name: 'Club Student Two',
        rollNumber: `CLBS2${stamp}`,
        email: `club.student.two.${stamp}@example.invalid`,
        role: 'student'
    }
};

describe('club and event API integration', () => {
    let users = [];
    let clubId;
    let eventId;
    let coordinatorAgent;
    let otherCoordinatorAgent;
    let administratorAgent;
    let firstStudentAgent;
    let secondStudentAgent;

    beforeAll(async () => {
        assertTestDatabaseUri(TEST_DB, process.env.MONGODB_URI);
        await mongoose.connect(TEST_DB);
        const passwordHash = await bcrypt.hash(password, 10);
        users = await User.create(Object.values(accounts).map((account) => ({
            ...account,
            password: passwordHash,
            year: '2',
            semester: '4',
            department: 'Engineering'
        })));
        coordinatorAgent = request.agent(app);
        otherCoordinatorAgent = request.agent(app);
        administratorAgent = request.agent(app);
        firstStudentAgent = request.agent(app);
        secondStudentAgent = request.agent(app);
        await Promise.all([
            coordinatorAgent.post('/api/login').send({
                username: accounts.coordinator.email,
                password
            }),
            otherCoordinatorAgent.post('/api/login').send({
                username: accounts.otherCoordinator.email,
                password
            }),
            administratorAgent.post('/api/login').send({
                username: accounts.administrator.email,
                password
            }),
            firstStudentAgent.post('/api/login').send({
                username: accounts.firstStudent.email,
                password
            }),
            secondStudentAgent.post('/api/login').send({
                username: accounts.secondStudent.email,
                password
            })
        ]);
    });

    afterAll(async () => {
        const userIds = users.map((user) => user._id);
        if (eventId) {
            await ClubEventEmailDelivery.deleteMany({ eventId });
            await ClubEventRegistration.deleteMany({ eventId });
            await ClubEvent.deleteOne({ _id: eventId });
        }
        if (clubId) {
            await ClubEvent.deleteMany({ clubId });
            await ClubMembership.deleteMany({ clubId });
            await Club.deleteOne({ _id: clubId });
        }
        if (userIds.length) {
            await ClubEventEmailDelivery.deleteMany({ studentId: { $in: userIds } });
            await ClubEventRegistration.deleteMany({ studentId: { $in: userIds } });
            await ClubMembership.deleteMany({ studentId: { $in: userIds } });
            await User.deleteMany({ _id: { $in: userIds } });
        }
        await mongoose.disconnect();
    });

    test('protects club data and completes student membership and event registration workflows', async () => {
        expect((await request(app).get('/api/clubs')).status).toBe(401);

        const clubResponse = await coordinatorAgent.post('/api/clubs').send({
            name: `Integration Club ${stamp}`,
            description: 'Club management integration record',
            logoUrl: ''
        });
        expect(clubResponse.status).toBe(201);
        clubId = clubResponse.body.id;
        expect((await coordinatorAgent.get('/api/clubs/managed')).body
            .some((club) => club.id === clubId)).toBe(true);
        expect((await administratorAgent.get('/api/clubs/managed')).body
            .some((club) => club.id === clubId)).toBe(true);
        expect((await coordinatorAgent.patch(`/api/clubs/${clubId}`).send({
            description: 'Updated club description'
        })).status).toBe(200);
        expect((await administratorAgent.patch(`/api/clubs/${clubId}`).send({
            description: 'Updated by administrator'
        })).status).toBe(200);

        const directory = await firstStudentAgent.get('/api/clubs');
        expect(directory.status).toBe(200);
        expect(directory.body.find((club) => club.id === clubId)).toEqual(expect.objectContaining({
            name: `Integration Club ${stamp}`,
            isMember: false
        }));
        expect(directory.body.find((club) => club.id === clubId).coordinator).toEqual({ name: accounts.coordinator.name });
        expect(JSON.stringify(directory.body)).not.toContain(accounts.coordinator.email);

        expect((await firstStudentAgent.post(`/api/clubs/${clubId}/membership`)).status).toBe(200);
        expect((await firstStudentAgent.get('/api/clubs')).body
            .find((club) => club.id === clubId).isMember).toBe(true);
        expect((await firstStudentAgent.delete(`/api/clubs/${clubId}/membership`)).status).toBe(200);
        expect((await firstStudentAgent.get('/api/clubs')).body
            .find((club) => club.id === clubId).isMember).toBe(false);
        expect((await firstStudentAgent.post(`/api/clubs/${clubId}/membership`)).status).toBe(200);
        expect((await coordinatorAgent.post('/api/clubs/events').send({
            clubId,
            title: 'Private draft',
            description: 'Students cannot create events',
            startsAt: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
            venue: 'Main Hall',
            registrationDeadline: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
            capacity: 1,
            status: 'draft'
        })).status).toBe(201);
        const createdEvent = await ClubEvent.findOne({ clubId, title: 'Private draft' });
        eventId = String(createdEvent._id);
        expect(createdEvent.emailNotificationStatus).toBe('not_queued');
        expect((await administratorAgent.patch(`/api/clubs/events/${eventId}`).send({
            title: 'Administrator reviewed draft'
        })).status).toBe(200);
        expect((await otherCoordinatorAgent.patch(`/api/clubs/events/${eventId}`).send({
            title: 'Unauthorized edit'
        })).status).toBe(403);
        expect((await firstStudentAgent.get('/api/clubs/events')).body).toHaveLength(0);
        expect((await firstStudentAgent.post('/api/clubs/events').send({ clubId })).status).toBe(403);

        const publication = await coordinatorAgent.patch(`/api/clubs/events/${eventId}`).send({
            status: 'published'
        });
        expect(publication.status).toBe(200);
        const publishedEvent = await ClubEvent.findById(eventId);
        const enqueuedAt = publishedEvent.emailEnqueuedAt;
        expect(publishedEvent.emailNotificationStatus).toBe('queued');
        expect((await coordinatorAgent.patch(`/api/clubs/events/${eventId}`).send({
            description: 'Updated event details'
        })).status).toBe(200);
        const editedEvent = await ClubEvent.findById(eventId);
        expect(editedEvent.emailNotificationStatus).toBe('queued');
        expect(editedEvent.emailEnqueuedAt.getTime()).toBe(enqueuedAt.getTime());

        const visibleEvents = await firstStudentAgent.get('/api/clubs/events');
        expect(visibleEvents.status).toBe(200);
        const visibleEvent = visibleEvents.body.find((event) => event.id === eventId);
        expect(visibleEvent).toBeDefined();
        expect(visibleEvent.emailDelivery).toBeUndefined();
        const registration = await firstStudentAgent.post(`/api/clubs/events/${eventId}/registration`);
        expect(registration.status).toBe(201);
        expect((await firstStudentAgent.post(`/api/clubs/events/${eventId}/registration`)).status).toBe(409);
        expect((await secondStudentAgent.post(`/api/clubs/events/${eventId}/registration`)).status).toBe(409);
        expect((await firstStudentAgent.delete(`/api/clubs/events/${eventId}/registration`)).status).toBe(200);
        expect((await secondStudentAgent.post(`/api/clubs/events/${eventId}/registration`)).status).toBe(201);

        const secondStudentId = String(users.find((user) => user.role === 'student' && user.email === accounts.secondStudent.email)._id);
        expect((await coordinatorAgent.patch(
            `/api/clubs/events/${eventId}/registrations/${secondStudentId}/attendance`
        ).send({ attended: true })).status).toBe(200);
        const roster = await coordinatorAgent.get(`/api/clubs/events/${eventId}/registrations`);
        expect(roster.status).toBe(200);
        expect(roster.body.every((registration) =>
            !registration.student || registration.student.email === undefined)).toBe(true);

        const analytics = await coordinatorAgent.get(`/api/clubs/${clubId}/analytics`);
        expect(analytics.status).toBe(200);
        expect(analytics.body).toEqual(expect.objectContaining({
            totalMembers: 1,
            totalEvents: 1,
            eventRegistrations: 1,
            eventParticipation: 1
        }));
        const history = await firstStudentAgent.get('/api/clubs/events/mine');
        expect(history.status).toBe(200);
        expect(history.body.find((item) => item.event.id === eventId).status).toBe('cancelled');

        // The club still has an upcoming event, so archiving must be refused until the event is removed.
        expect((await coordinatorAgent.delete(`/api/clubs/${clubId}`)).status).toBe(409);
        expect((await coordinatorAgent.delete(`/api/clubs/events/${eventId}`)).status).toBe(200);
        const deletedEventHistory = await firstStudentAgent.get('/api/clubs/events/mine');
        expect(deletedEventHistory.body.find((item) => item.event.id === eventId).event.deleted).toBe(true);
        expect((await coordinatorAgent.delete(`/api/clubs/${clubId}`)).status).toBe(200);
    });
});
