function parseMongoTarget(uri) {
    if (typeof uri !== 'string' || !uri.trim()) {
        throw new Error('A MongoDB URI is required');
    }

    let parsed;
    try {
        parsed = new URL(uri);
    } catch {
        throw new Error('The MongoDB URI is invalid');
    }
    if (!['mongodb:', 'mongodb+srv:'].includes(parsed.protocol)) {
        throw new Error('The database URI must use MongoDB');
    }

    const database = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
    if (!database) throw new Error('The MongoDB URI must include a database name');

    return {
        database,
        host: parsed.hostname.toLowerCase(),
        port: parsed.protocol === 'mongodb+srv:' ? '' : parsed.port || '27017'
    };
}

function assertDemoDatabaseUri(uri) {
    const target = parseMongoTarget(uri);
    if (!target.database.toLowerCase().endsWith('_demo')) {
        throw new Error('Demo data operations require a database name ending in _demo');
    }
    return target.database;
}

function sameMongoTarget(left, right) {
    const leftTarget = parseMongoTarget(left);
    const rightTarget = parseMongoTarget(right);
    return leftTarget.host === rightTarget.host &&
        leftTarget.port === rightTarget.port &&
        leftTarget.database === rightTarget.database;
}

function assertTestDatabaseUri(testUri, appUri) {
    if (typeof testUri !== 'string' || !testUri.trim()) {
        throw new Error('MONGODB_TEST_URI is required for database integration tests');
    }

    const target = parseMongoTarget(testUri);
    if (!target.database.toLowerCase().includes('test')) {
        throw new Error('MONGODB_TEST_URI must point to a database name containing "test"');
    }
    if (appUri && sameMongoTarget(testUri, appUri)) {
        throw new Error('MONGODB_TEST_URI must not point to the configured application database');
    }
    return target.database;
}

module.exports = {
    assertDemoDatabaseUri,
    assertTestDatabaseUri,
    sameMongoTarget
};
