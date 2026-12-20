function createRequireRole(User, ...allowedRoles) {
    return async (req, res, next) => {
        try {
            const user = await User.findById(req.session.userId).select('role');
            if (!user) {
                return res.status(401).json({ error: 'Please login first' });
            }

            const role = user.role || 'student';
            if (!allowedRoles.includes(role)) {
                return res.status(403).json({ error: 'You do not have permission to perform this action' });
            }

            req.userRole = role;
            return next();
        } catch (error) {
            console.error('Role authorization error:', error);
            return res.status(500).json({ error: 'Unable to verify your permissions' });
        }
    };
}

module.exports = { createRequireRole };
