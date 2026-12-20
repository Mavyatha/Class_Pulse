function getErrorResponse(error) {
    if (error?.type === 'entity.too.large') {
        return { status: 413, message: 'Request body exceeds the allowed size' };
    }
    if (error?.type === 'entity.parse.failed') {
        return { status: 400, message: 'Request body must contain valid JSON' };
    }
    if (error?.name === 'ValidationError') {
        return { status: 400, message: 'Request validation failed' };
    }
    if (error?.name === 'CastError') {
        return { status: 400, message: 'A request value is invalid' };
    }
    if (error?.code === 11000) {
        return { status: 409, message: 'A record with these details already exists' };
    }
    if (Number.isInteger(error?.status) && error.status >= 400 && error.status < 500) {
        return {
            status: error.status,
            message: 'The request could not be completed'
        };
    }
    return { status: 500, message: 'An unexpected server error occurred' };
}

function apiErrorHandler(error, req, res, next) {
    if (res.headersSent) return next(error);

    const response = getErrorResponse(error);
    if (response.status >= 500) {
        if (process.env.NODE_ENV !== 'production') {
            console.error('Unhandled API error:', error);
        } else {
            // Production logs only the error class: messages can embed connection strings or credentials.
            console.error('Unhandled API error type:', error?.name || 'Error');
        }
    }
    return res.status(response.status).json({ error: response.message });
}

module.exports = { apiErrorHandler, getErrorResponse };
