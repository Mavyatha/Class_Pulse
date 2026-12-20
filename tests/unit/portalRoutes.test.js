const express = require('express');
const request = require('supertest');
jest.mock('../../models/portal', () => ({
    Subject: {},
    FacultyProfile: {},
    Department: { findOne: jest.fn() },
    Section: {}
}));
const { createPortalRouter } = require('../../routes/portal');
const { Department } = require('../../models/portal');

const USER_ID = '507f1f77bcf86cd799439011';
const DEPARTMENT_ID = '507f1f77bcf86cd799439012';

describe('portal section routes', () => {
    afterEach(() => {
        jest.restoreAllMocks();
    });

    test('returns an explicit error when department validation fails', async () => {
        const User = {
            findById: jest.fn(() => ({
                select: jest.fn().mockResolvedValue({ role: 'admin' })
            }))
        };
        Department.findOne.mockRejectedValue(new Error('database unavailable'));
        const app = express();
        app.use(express.json());
        app.use((req, res, next) => {
            req.session = { userId: USER_ID };
            next();
        });
        app.use('/portal', createPortalRouter({
            User,
            Department,
            Section: {},
            Subject: {},
            FacultyProfile: {},
            requireLogin: (req, res, next) => next()
        }));
        jest.spyOn(console, 'error').mockImplementation(() => {});

        const response = await request(app)
            .patch(`/portal/sections/${USER_ID}`)
            .send({ departmentId: DEPARTMENT_ID });

        expect(response.status).toBe(500);
        expect(response.body).toEqual({ error: 'Unable to validate this department right now' });
        expect(Department.findOne).toHaveBeenCalledWith({ _id: DEPARTMENT_ID, active: true });
    });

    test('rejects non-string section query values before database access', async () => {
        const Section = { find: jest.fn() };
        const app = express();
        app.use(express.json());
        app.use((req, res, next) => {
            req.session = { userId: USER_ID };
            next();
        });
        app.use('/portal', createPortalRouter({
            User: {
                findById: jest.fn(() => ({
                    select: jest.fn().mockResolvedValue({ role: 'admin' })
                }))
            },
            Department: {},
            Section,
            Subject: {},
            FacultyProfile: {},
            requireLogin: (req, res, next) => next()
        }));

        const response = await request(app).get('/portal/sections?year[]=1');

        expect(response.status).toBe(400);
        expect(response.body).toEqual({ error: 'Choose a valid year' });
        expect(Section.find).not.toHaveBeenCalled();
    });
});
