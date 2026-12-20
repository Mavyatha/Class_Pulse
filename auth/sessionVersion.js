function getAuthVersion(value) {
    return Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

function nextAuthVersion(value) {
    return getAuthVersion(value) + 1;
}

function createRequireLogin(User) {
    return async (req, res, next) => {
        if (!req.session.userId) {
            return res.status(401).json({ error: 'Please login first' });
        }

        try {
            const user = await User.findById(req.session.userId).select('authVersion');
            if (!user || getAuthVersion(req.session.authVersion) !== getAuthVersion(user.authVersion)) {
                return req.session.destroy((error) => {
                    if (error) {
                        console.error('Stale session destroy error:', error);
                        return res.status(500).json({ error: 'Unable to validate session' });
                    }
                    return res.status(401).json({ error: 'Please login first' });
                });
            }

            return next();
        } catch (error) {
            console.error('Session validation error:', error);
            return res.status(500).json({ error: 'Unable to validate session' });
        }
    };
}

module.exports = { createRequireLogin, getAuthVersion, nextAuthVersion };
