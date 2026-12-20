const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { apiErrorHandler, getErrorResponse } = require('../../middleware/apiErrorHandler');
const { createFeesRouter } = require('../../routes/fees');
const { createMarksRouter } = require('../../routes/marks');

describe('central API error handling', () => {
    test('maps malformed JSON and oversized bodies to safe client errors', async () => {
        const app = express();
        app.use(express.json({ limit: '32b' }));
        app.post('/api/test', (req, res) => res.json({ success: true }));
        app.use(apiErrorHandler);

        const malformed = await request(app)
            .post('/api/test')
            .set('Content-Type', 'application/json')
            .send('{"broken":');
        const oversized = await request(app)
            .post('/api/test')
            .send({ value: 'x'.repeat(100) });

        expect(malformed.status).toBe(400);
        expect(malformed.body).toEqual({ error: 'Request body must contain valid JSON' });
        expect(oversized.status).toBe(413);
        expect(oversized.body).toEqual({ error: 'Request body exceeds the allowed size' });
    });

    test('maps Mongoose validation, cast, and duplicate-key errors', () => {
        const validationError = new mongoose.Error.ValidationError();
        const castError = new mongoose.Error.CastError('ObjectId', 'invalid', '_id');

        expect(getErrorResponse(validationError)).toEqual({
            status: 400,
            message: 'Request validation failed'
        });
        expect(getErrorResponse(castError)).toEqual({
            status: 400,
            message: 'A request value is invalid'
        });
        expect(getErrorResponse({ code: 11000 })).toEqual({
            status: 409,
            message: 'A record with these details already exists'
        });
    });

    test('does not expose arbitrary messages from status-coded errors', () => {
        expect(getErrorResponse(Object.assign(
            new Error('sensitive database detail'),
            { status: 400 }
        ))).toEqual({
            status: 400,
            message: 'The request could not be completed'
        });
    });

    test('handles payment session creation failure without exposing database errors', async () => {
        const app = express();
        app.use(express.json());
        app.use((req, res, next) => {
            req.session = { userId: '507f1f77bcf86cd799439011' };
            next();
        });
        app.use('/fees', createFeesRouter({
            User: {},
            requireLogin: (req, res, next) => next(),
            requireAdmin: (req, res, next) => next()
        }));
        const startSession = jest.spyOn(mongoose, 'startSession')
            .mockRejectedValue(new Error('private database connection detail'));
        const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});

        let response;
        try {
            response = await request(app)
                .patch('/fees/payments/507f1f77bcf86cd799439012')
                .send({ status: 'rejected', note: '' });
        } finally {
            startSession.mockRestore();
            consoleError.mockRestore();
        }

        expect(response.status).toBe(500);
        expect(response.body).toEqual({ error: 'Unable to update the payment status right now' });
        expect(JSON.stringify(response.body)).not.toContain('private database connection detail');
    });

    test('rejects malformed grading-scale entries before accessing models', async () => {
        const app = express();
        app.use(express.json());
        app.use(createMarksRouter({
            User: {},
            requireLogin: (req, res, next) => next(),
            requireAdmin: (req, res, next) => next()
        }));

        const response = await request(app)
            .post('/grading-schemes')
            .send({ name: 'Standard', grades: [null] });

        expect(response.status).toBe(400);
        expect(response.body).toEqual({
            error: 'Provide a name and a valid configurable grade scale'
        });
    });

    test('does not expose unexpected error details in production responses', () => {
        const previousEnvironment = process.env.NODE_ENV;
        const error = new Error('database connection includes a private credential');
        const response = {
            headersSent: false,
            status: jest.fn().mockReturnThis(),
            json: jest.fn()
        };
        const next = jest.fn();
        process.env.NODE_ENV = 'production';

        try {
            apiErrorHandler(error, {}, response, next);
        } finally {
            if (previousEnvironment === undefined) delete process.env.NODE_ENV;
            else process.env.NODE_ENV = previousEnvironment;
        }

        expect(response.status).toHaveBeenCalledWith(500);
        expect(response.json).toHaveBeenCalledWith({
            error: 'An unexpected server error occurred'
        });
        expect(JSON.stringify(response.json.mock.calls)).not.toContain('private credential');
        expect(next).not.toHaveBeenCalled();
    });
});
