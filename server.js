require('dotenv').config();

const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const nodemailer = require('nodemailer');
const cron = require('node-cron');
const session = require('express-session');
const MongoStore = require('connect-mongo').default;
const fs = require('fs');
const path = require('path');
const {
    createRequireLogin,
    getAuthVersion,
    nextAuthVersion
} = require('./auth/sessionVersion');
const { createPortalRouter } = require('./routes/portal');
const { createAttendanceRouter } = require('./routes/attendance');
const { createMarksRouter } = require('./routes/marks');
const { createFeesRouter } = require('./routes/fees');
const { createAssignmentsRouter } = require('./routes/assignments');
const { createCatalogRouter } = require('./routes/catalog');
const { createAdminRouter } = require('./routes/admin');
const { createAnnouncementRouter } = require('./routes/announcements');
const { createClubRouter } = require('./routes/clubs');
const { runPortalDueNotificationJob } = require('./services/portalDueNotifications');
const { runClubEventEmailJob } = require('./services/clubEventEmailNotifications');
const { createRequireRole } = require('./auth/authorization');
const portalModels = require('./models/portal');
const { assertDemoDatabaseUri } = require('./services/demoDatabase');
const { apiErrorHandler } = require('./middleware/apiErrorHandler');
const { createAuthRateLimiters } = require('./middleware/rateLimiter');
const { securityHeaders } = require('./middleware/securityHeaders');
const { sendMockClubEventAnnouncement } = require('./services/mockClubEventEmail');
const { findActiveCohort } = require('./services/cohortEnrollment');
const {
    TimetableValidationError,
    isTime,
    normalizeTimetableSlots,
    timeInMinutes
} = require('./services/timetableValidation');

const NODE_ENV = process.env.NODE_ENV || 'development';
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/classroom_notifier';
const DEMO_MODE = process.env.CLASSPULSE_DEMO_MODE === 'true';
const SESSION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const SESSION_SECRET = process.env.SESSION_SECRET ||
    (NODE_ENV === 'test' ? 'test-only-session-secret' : crypto.randomBytes(32).toString('hex'));
const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:5173';
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const ACTIVE_DAY_KEYS = WEEKDAYS.map(day => day.toLowerCase());
const DEFAULT_ACTIVE_DAYS = {
    monday: true,
    tuesday: true,
    wednesday: true,
    thursday: true,
    friday: true,
    saturday: false,
    sunday: false
};
const REMINDER_TIMES = [5, 10, 15, 30];
const REMINDER_DELIVERY_RETENTION_SECONDS = 90 * 24 * 60 * 60;
const CLIENT_DIST_DIR = path.join(__dirname, 'client', 'dist');

if (DEMO_MODE) {
    if (NODE_ENV === 'production') {
        throw new Error('Demo mode cannot be enabled in production');
    }
    assertDemoDatabaseUri(MONGODB_URI);
}

if (NODE_ENV === 'production') {
    const requiredEnvironment = ['MONGODB_URI', 'SESSION_SECRET', 'FRONTEND_URL', 'EMAIL_USER', 'EMAIL_PASS'];
    const missingEnvironment = requiredEnvironment.filter(key => !process.env[key]);
    if (missingEnvironment.length) {
        throw new Error(`Missing required production environment variables: ${missingEnvironment.join(', ')}`);
    }
    if (process.env.SESSION_SECRET.length < 32) {
        throw new Error('SESSION_SECRET must contain at least 32 characters in production');
    }
    const frontendUrl = new URL(FRONTEND_URL);
    if (frontendUrl.protocol !== 'https:') {
        throw new Error('FRONTEND_URL must use HTTPS in production');
    }
}

const app = express();
const authRateLimiters = createAuthRateLimiters();
const CASE_INSENSITIVE = { locale: 'en', strength: 2 };
const PASSWORD_POLICY = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z\d]).{8,}$/;

// Middleware
if (NODE_ENV === 'production') {
    app.set('trust proxy', 1);
}
app.disable('x-powered-by');
app.use(securityHeaders({ production: NODE_ENV === 'production' }));
app.use(express.json({ limit: '32kb' }));
app.use(express.urlencoded({ extended: true }));
app.use('/api/catalog', createCatalogRouter());
const sessionStore = NODE_ENV === 'test'
    ? undefined
    : MongoStore.create({
        mongoUrl: MONGODB_URI,
        collectionName: 'sessions',
        ttl: Math.floor(SESSION_MAX_AGE_MS / 1000)
    });
app.use(session({
    name: 'classpulse.sid',
    secret: SESSION_SECRET,
    store: sessionStore,
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        secure: NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: SESSION_MAX_AGE_MS
    }
}));

// ==================== SCHEMAS ====================
const userSchema = new mongoose.Schema({
    name: { type: String, required: true },
    rollNumber: { type: String, required: true, unique: true },
    email: { type: String, required: true, unique: true },
    password: { type: String, required: true },
    year: { type: String, required: true },
    semester: { type: String, required: true },
    department: { type: String, required: true },
    section: { type: String, default: '', trim: true, maxlength: 30 },
    role: { type: String, enum: ['student', 'faculty', 'admin', 'clubCoordinator'], default: 'student' },
    authVersion: { type: Number, default: 0 },
    passwordResetTokenHash: { type: String, index: true, select: false },
    passwordResetExpires: { type: Date, select: false },
    createdAt: { type: Date, default: Date.now }
});

const timetableSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, required: true, ref: 'User' },
    day: { type: String, required: true },
    slots: [{
        startTime: String,
        endTime: String,
        subject: String,
        faculty: String,
        building: String,
        roomNo: String
    }]
});

const settingSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, required: true, unique: true },
    emailEnabled: { type: Boolean, default: true },
    reminderTime: { type: Number, default: 10 },
    activeDays: {
        monday: { type: Boolean, default: true },
        tuesday: { type: Boolean, default: true },
        wednesday: { type: Boolean, default: true },
        thursday: { type: Boolean, default: true },
        friday: { type: Boolean, default: true },
        saturday: { type: Boolean, default: false },
        sunday: { type: Boolean, default: false }
    }
});

const reminderDeliverySchema = new mongoose.Schema({
    _id: { type: String, required: true },
    createdAt: { type: Date, required: true }
}, {
    versionKey: false,
    collection: 'reminder_deliveries'
});
reminderDeliverySchema.index(
    { createdAt: 1 },
    { expireAfterSeconds: REMINDER_DELIVERY_RETENTION_SECONDS }
);

const User = mongoose.model('User', userSchema);
const Timetable = mongoose.model('Timetable', timetableSchema);
const Setting = mongoose.model('Setting', settingSchema);
const ReminderDelivery = mongoose.model('ReminderDelivery', reminderDeliverySchema);

// ==================== EMAIL SETUP ====================
const transporter = nodemailer.createTransport({
    service: 'gmail',
    host: 'smtp.gmail.com',
    port: 587,
    secure: false,
    auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS
    }
});

// ==================== AUTH MIDDLEWARE ====================
const requireLogin = createRequireLogin(User);
const requireAdmin = createRequireRole(User, 'admin');
app.use('/api/portal', createPortalRouter({ User, requireLogin }));
app.use('/api/portal/attendance', createAttendanceRouter({ User, requireLogin }));
app.use('/api/portal/marks', createMarksRouter({
    User,
    requireLogin,
    requireAdmin
}));
app.use('/api/portal/fees', createFeesRouter({ User, requireLogin, requireAdmin }));
app.use('/api/portal/assignments', createAssignmentsRouter({ User, requireLogin }));
app.use('/api/portal', createAnnouncementRouter({
    User,
    ...portalModels,
    requireLogin
}));
app.use('/api/clubs', createClubRouter({
    User,
    ...portalModels,
    requireLogin
}));
app.use('/api/portal/admin', createAdminRouter({ User, Timetable, requireLogin, requireAdmin }));

function publicUser(user) {
    const data = user.toObject ? user.toObject() : { ...user };
    delete data.password;
    delete data.authVersion;
    delete data.passwordResetTokenHash;
    delete data.passwordResetExpires;
    return data;
}

function escapeHtml(value) {
    return String(value || '').replace(/[&<>"']/g, character => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    })[character]);
}

function createReminderDeliveryId(userId, kind, eventDate, details) {
    const dateKey = [
        eventDate.getFullYear(),
        String(eventDate.getMonth() + 1).padStart(2, '0'),
        String(eventDate.getDate()).padStart(2, '0')
    ].join('-');
    const payload = JSON.stringify([String(userId), kind, dateKey, details]);
    return crypto.createHash('sha256').update(payload).digest('hex');
}

async function claimReminderDelivery(deliveryId, createdAt = new Date()) {
    try {
        await ReminderDelivery.create({ _id: deliveryId, createdAt });
        return true;
    } catch (error) {
        if (error.code === 11000) return false;
        throw error;
    }
}

function clearSessionCookie(res) {
    res.clearCookie('classpulse.sid', {
        path: '/',
        httpOnly: true,
        sameSite: 'lax',
        secure: NODE_ENV === 'production'
    });
}

// ==================== API ROUTES ====================

// Register
app.post('/api/register', authRateLimiters.register, async (req, res) => {
    try {
        const { name, rollNumber, email, password, year, semester, department } = req.body || {};
        const section = req.body?.section === undefined ? '' : req.body.section;

        const fields = [name, rollNumber, email, password, year, semester, department];
        if (fields.some(value => typeof value !== 'string' || !value.trim())) {
            return res.status(400).json({ error: 'All fields are required' });
        }
        if (name.trim().length > 100 || rollNumber.trim().length > 100 ||
            email.trim().length > 254 || year.trim().length > 100 ||
            semester.trim().length > 100 || department.trim().length > 100) {
            return res.status(400).json({ error: 'One or more account fields exceed the allowed length' });
        }
        if (typeof section !== 'string' || !section.trim() || section.trim().length > 30) {
            return res.status(400).json({ error: 'Choose a valid active section' });
        }

        const cleanName = name.trim();
        const cleanRollNumber = rollNumber.trim();
        const cleanEmail = email.trim().toLowerCase();
        const cleanYear = year.trim();
        const cleanSemester = semester.trim();
        const cleanDepartment = department.trim();

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
            return res.status(400).json({ error: 'Please enter a valid email address' });
        }
        if (!PASSWORD_POLICY.test(password)) {
            return res.status(400).json({
                error: 'Password must be at least 8 characters and include uppercase and lowercase letters, a number, and a symbol'
            });
        }

        const cohort = await findActiveCohort({
            Department: portalModels.Department,
            Section: portalModels.Section,
            departmentName: cleanDepartment,
            year: cleanYear,
            semester: cleanSemester,
            section: section.trim()
        });
        if (!cohort) {
            return res.status(400).json({
                error: 'Choose an active department, year, semester, and section'
            });
        }

        const existingUser = await User.findOne({
            $or: [{ email: cleanEmail }, { rollNumber: cleanRollNumber }]
        }).collation(CASE_INSENSITIVE);
        if (existingUser) {
            return res.status(409).json({ error: 'User already exists' });
        }
        
        const hashedPassword = await bcrypt.hash(password, 10);
        
        const user = new User({
            name: cleanName,
            rollNumber: cleanRollNumber,
            email: cleanEmail,
            password: hashedPassword,
            year: cleanYear,
            semester: cleanSemester,
            department: cohort.department.name,
            section: cohort.section.name
        });
        await user.save();
        
        const settings = new Setting({ userId: user._id });
        await settings.save();
        
        res.status(201).json({ success: true, message: 'Registration successful' });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({ error: 'User already exists' });
        }
        console.error('Registration error:', error);
        res.status(500).json({ error: 'Unable to create the account right now' });
    }
});

// Login
app.post('/api/login', authRateLimiters.login, async (req, res) => {
    try {
        const { username, password } = req.body || {};

        if (typeof username !== 'string' || !username.trim() ||
            typeof password !== 'string' || !password) {
            return res.status(400).json({ error: 'Username and password are required' });
        }

        const user = await User.findOne({
            $or: [{ email: username.trim() }, { rollNumber: username.trim() }]
        }).collation(CASE_INSENSITIVE);
        
        if (!user) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }
        
        const validPassword = await bcrypt.compare(password, user.password);
        if (!validPassword) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }
        
        req.session.regenerate((sessionError) => {
            if (sessionError) {
                console.error('Login session error:', sessionError);
                return res.status(500).json({ error: 'Unable to sign in right now' });
            }

            req.session.userId = user._id;
            req.session.userName = user.name;
            req.session.authVersion = getAuthVersion(user.authVersion);
            req.session.save((saveError) => {
                if (saveError) {
                    console.error('Login session save error:', saveError);
                    return res.status(500).json({ error: 'Unable to sign in right now' });
                }
                return res.json({
                    success: true,
                    redirect: '/dashboard',
                    user: publicUser(user)
                });
            });
        });
    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({ error: 'Unable to sign in right now' });
    }
});

// Request a password reset without revealing whether an email is registered.
app.post('/api/forgot-password', authRateLimiters.forgotPassword, async (req, res) => {
    try {
        const { email } = req.body || {};
        if (typeof email !== 'string' || !email.trim() || email.trim().length > 254) {
            return res.status(400).json({ error: 'A valid email address is required' });
        }

        const cleanEmail = email.trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
            return res.status(400).json({ error: 'A valid email address is required' });
        }

        const user = await User.findOne({ email: cleanEmail }).collation(CASE_INSENSITIVE);
        if (user) {
            const resetToken = crypto.randomBytes(32).toString('hex');
            user.passwordResetTokenHash = crypto
                .createHash('sha256')
                .update(resetToken)
                .digest('hex');
            user.passwordResetExpires = new Date(Date.now() + 60 * 60 * 1000);
            await user.save();

            const resetUrl = new URL('/reset-password', FRONTEND_URL);
            resetUrl.searchParams.set('token', resetToken);

            try {
                if (DEMO_MODE) {
                    throw new Error('Password reset email is disabled in demo mode');
                }
                if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
                    throw new Error('Email delivery is not configured');
                }
                await transporter.sendMail({
                    from: process.env.EMAIL_USER,
                    to: user.email,
                    subject: 'Reset your classPulse password',
                    text: `Use this link to reset your classPulse password. The link expires in one hour:\n\n${resetUrl.toString()}\n\nIf you did not request this, you can ignore this email.`
                });
            } catch (emailError) {
                console.error('Password reset email error:', emailError.message);
                user.passwordResetTokenHash = undefined;
                user.passwordResetExpires = undefined;
                await user.save();
            }
        }

        res.json({
            success: true,
            message: 'If an account with that email exists, password reset instructions will be sent.'
        });
    } catch (error) {
        console.error('Password reset request error:', error);
        res.status(500).json({ error: 'Unable to process the password reset request' });
    }
});

app.post('/api/reset-password', authRateLimiters.resetPassword, async (req, res) => {
    try {
        const { token, password } = req.body || {};
        if (typeof token !== 'string' || !/^[a-f0-9]{64}$/i.test(token)) {
            return res.status(400).json({ error: 'Invalid or expired reset token' });
        }
        if (typeof password !== 'string' || !PASSWORD_POLICY.test(password)) {
            return res.status(400).json({
                error: 'Password must be at least 8 characters and include uppercase and lowercase letters, a number, and a symbol'
            });
        }

        const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
        const user = await User.findOne({
            passwordResetTokenHash: tokenHash,
            passwordResetExpires: { $gt: new Date() }
        }).select('+passwordResetTokenHash +passwordResetExpires');

        if (!user) {
            return res.status(400).json({ error: 'Invalid or expired reset token' });
        }

        user.password = await bcrypt.hash(password, 10);
        user.authVersion = nextAuthVersion(user.authVersion);
        user.passwordResetTokenHash = undefined;
        user.passwordResetExpires = undefined;
        await user.save();

        res.json({ success: true, message: 'Password updated successfully' });
    } catch (error) {
        console.error('Password reset error:', error);
        res.status(500).json({ error: 'Unable to reset password right now' });
    }
});

// Logout
app.post('/api/logout', (req, res) => {
    req.session.destroy((error) => {
        if (error) {
            console.error('Logout session destroy error:', error);
            return res.status(500).json({ error: 'Unable to log out right now' });
        }
        clearSessionCookie(res);
        res.json({ success: true });
    });
});

app.get('/logout', (req, res) => {
    req.session.destroy((error) => {
        if (error) {
            console.error('Logout session destroy error:', error);
            return res.status(500).json({ error: 'Unable to log out right now' });
        }
        clearSessionCookie(res);
        res.redirect('/');
    });
});

// Get user profile
app.get('/api/profile', requireLogin, async (req, res) => {
    try {
        const user = await User.findById(req.session.userId).select('-password -authVersion');
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        res.json(publicUser(user));
    } catch (error) {
        console.error('Profile retrieval error:', error);
        res.status(500).json({ error: 'Unable to load your profile right now' });
    }
});

app.patch('/api/profile', requireLogin, async (req, res) => {
    try {
        const body = req.body || {};
        if (['year', 'semester', 'department', 'section'].some(field => body[field] !== undefined)) {
            return res.status(403).json({ error: 'Only an administrator can update enrollment details' });
        }

        const allowedFields = ['name', 'email'];
        const updates = {};

        for (const field of allowedFields) {
            if (body[field] === undefined) continue;
            if (field === 'section' && typeof body[field] === 'string') {
                updates.section = body[field].trim();
                continue;
            }
            if (typeof body[field] !== 'string' || !body[field].trim()) {
                return res.status(400).json({ error: `${field} is required` });
            }
            updates[field] = field === 'email' ? body[field].trim().toLowerCase() : body[field].trim();
        }

        if (!Object.keys(updates).length) {
            return res.status(400).json({ error: 'Provide at least one profile field to update' });
        }
        if (updates.name && updates.name.length > 100) {
            return res.status(400).json({ error: 'Name must be 100 characters or fewer' });
        }
        if (['year', 'semester', 'department'].some(field => updates[field] && updates[field].length > 100)) {
            return res.status(400).json({ error: 'Profile fields must be 100 characters or fewer' });
        }
        if (updates.section && updates.section.length > 30) {
            return res.status(400).json({ error: 'Section must be 30 characters or fewer' });
        }
        if (updates.email && (
            updates.email.length > 254 ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(updates.email)
        )) {
            return res.status(400).json({ error: 'Please enter a valid email address' });
        }

        const user = await User.findById(req.session.userId);
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        if (updates.email && updates.email !== user.email.toLowerCase()) {
            const existingUser = await User.findOne({
                email: updates.email,
                _id: { $ne: user._id }
            }).collation(CASE_INSENSITIVE);
            if (existingUser) {
                return res.status(409).json({ error: 'That email address is already in use' });
            }
        }

        Object.assign(user, updates);
        await user.save();
        req.session.userName = user.name;
        res.json({ success: true, user: publicUser(user) });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({ error: 'That profile value is already in use' });
        }
        console.error('Profile update error:', error);
        res.status(500).json({ error: 'Unable to update your profile right now' });
    }
});

// Save timetable
app.post('/api/timetable', requireLogin, async (req, res) => {
    try {
        const { day, slots } = req.body || {};
        let normalizedSlots;
        try {
            normalizedSlots = normalizeTimetableSlots(day, slots);
        } catch (validationError) {
            if (validationError instanceof TimetableValidationError) {
                return res.status(400).json({ error: validationError.message });
            }
            throw validationError;
        }

        let timetable = await Timetable.findOne({ userId: req.session.userId, day });
        if (timetable) {
            timetable.slots = normalizedSlots;
            await timetable.save();
        } else {
            timetable = new Timetable({
                userId: req.session.userId,
                day,
                slots: normalizedSlots
            });
            await timetable.save();
        }

        res.json({ success: true, timetable });
    } catch (error) {
        console.error('Timetable save error:', error);
        res.status(500).json({ error: 'Unable to save the timetable right now' });
    }
});

// Get timetable
app.get('/api/timetable', requireLogin, async (req, res) => {
    try {
        const timetables = await Timetable.find({ userId: req.session.userId });
        timetables.sort((a, b) => WEEKDAYS.indexOf(a.day) - WEEKDAYS.indexOf(b.day));
        res.json(timetables);
    } catch (error) {
        console.error('Timetable retrieval error:', error);
        res.status(500).json({ error: 'Unable to load the timetable right now' });
    }
});

// Save settings
app.post('/api/settings', requireLogin, async (req, res) => {
    try {
        const settings = await Setting.findOne({ userId: req.session.userId }) ||
            new Setting({ userId: req.session.userId });
        const { emailEnabled, reminderTime, activeDays } = req.body || {};

        if (emailEnabled !== undefined) {
            if (typeof emailEnabled !== 'boolean') {
                return res.status(400).json({ error: 'Email notifications must be enabled or disabled' });
            }
            settings.emailEnabled = emailEnabled;
        }
        if (reminderTime !== undefined) {
            if (!REMINDER_TIMES.includes(reminderTime)) {
                return res.status(400).json({ error: 'Choose a supported reminder time' });
            }
            settings.reminderTime = reminderTime;
        }
        if (activeDays !== undefined) {
            if (!activeDays || typeof activeDays !== 'object' || Array.isArray(activeDays)) {
                return res.status(400).json({ error: 'Active days must be provided as day settings' });
            }
            for (const key of Object.keys(activeDays)) {
                if (!ACTIVE_DAY_KEYS.includes(key) || typeof activeDays[key] !== 'boolean') {
                    return res.status(400).json({ error: 'Active day values must be true or false' });
                }
            }
            const currentDays = settings.activeDays && typeof settings.activeDays.toObject === 'function'
                ? settings.activeDays.toObject()
                : settings.activeDays || {};
            settings.activeDays = {
                ...DEFAULT_ACTIVE_DAYS,
                ...currentDays,
                ...activeDays
            };
        }
        if (emailEnabled === undefined && reminderTime === undefined && activeDays === undefined) {
            return res.status(400).json({ error: 'Provide at least one setting to update' });
        }

        await settings.save();
        res.json({ success: true, settings });
    } catch (error) {
        console.error('Settings save error:', error);
        res.status(500).json({ error: 'Unable to save settings right now' });
    }
});

// Get settings
app.get('/api/settings', requireLogin, async (req, res) => {
    try {
        let settings = await Setting.findOne({ userId: req.session.userId });
        if (!settings) {
            settings = new Setting({ userId: req.session.userId });
            await settings.save();
        }
        res.json(settings);
    } catch (error) {
        console.error('Settings retrieval error:', error);
        res.status(500).json({ error: 'Unable to load settings right now' });
    }
});

// ==================== ACCOUNT DELETION ====================
app.delete('/api/delete-account', requireLogin, async (req, res) => {
    try {
        const userId = req.session.userId;
        const user = await User.findById(userId);
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        const coordinatedClubs = await portalModels.Club.countDocuments({ coordinatorId: userId });
        if (coordinatedClubs) {
            return res.status(409).json({
                error: 'Ask an administrator to reassign or archive your clubs before deleting this account'
            });
        }

        const timetableResult = await Timetable.deleteMany({ userId });
        await Setting.deleteOne({ userId });
        const registrations = await portalModels.ClubEventRegistration.aggregate([
            { $match: { studentId: user._id, status: 'registered' } },
            { $group: { _id: '$eventId', count: { $sum: 1 } } }
        ]);
        await Promise.all(registrations.map(({ _id: eventId, count }) =>
            portalModels.ClubEvent.updateOne(
                { _id: eventId, registrationCount: { $gte: count } },
                { $inc: { registrationCount: -count } }
            )
        ));
        const [membershipResult, registrationResult, emailDeliveryResult] = await Promise.all([
            portalModels.ClubMembership.deleteMany({ studentId: userId }),
            portalModels.ClubEventRegistration.deleteMany({ studentId: userId }),
            portalModels.ClubEventEmailDelivery.deleteMany({ studentId: userId })
        ]);
        await User.findByIdAndDelete(userId);

        req.session.destroy((error) => {
            if (error) {
                console.error('Account deletion session error:', error);
                clearSessionCookie(res);
            } else {
                clearSessionCookie(res);
            }
            res.json({
                success: true,
                message: 'Account deleted successfully',
                deleted: {
                    timetables: timetableResult.deletedCount,
                    clubMemberships: membershipResult.deletedCount,
                    eventRegistrations: registrationResult.deletedCount,
                    eventEmailDeliveryLogs: emailDeliveryResult.deletedCount
                }
            });
        });
    } catch (error) {
        console.error('Account deletion error:', error);
        res.status(500).json({ error: 'Unable to delete your account right now' });
    }
});

// ==================== TEST EMAIL ENDPOINT ====================
// Diagnostic endpoint: any signed-in user in development/test, administrators only in production.
const testEmailGuard = NODE_ENV === 'production' ? requireAdmin : (req, res, next) => next();
app.get('/test-email', requireLogin, testEmailGuard, async (req, res) => {
    try {
        if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
            return res.status(503).json({ error: 'Email delivery is not configured' });
        }
        const user = await User.findById(req.session.userId);
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        const mailOptions = {
            from: process.env.EMAIL_USER,
            to: user.email,
            subject: '✅ Test Email from Classroom Notifier',
            html: '<h2>Test Successful! 🎉</h2><p>Your email configuration is working.</p>'
        };
        
        const info = await transporter.sendMail(mailOptions);
        res.json({ success: true, messageId: info.messageId });
    } catch (error) {
        console.error('Test email error:', error);
        res.status(500).json({ error: 'Unable to send a test email right now' });
    }
});

// ==================== NOTIFICATION FUNCTION ====================
async function sendEmailNotification(userId, subject, message, details) {
    try {
        if (!DEMO_MODE && (!process.env.EMAIL_USER || !process.env.EMAIL_PASS)) {
            console.error('Email notifications are not configured');
            return false;
        }
        const user = await User.findById(userId);
        if (!user) return false;
        
        const settings = await Setting.findOne({ userId });
        if (!settings || !settings.emailEnabled) return false;
        if (DEMO_MODE) {
            return typeof user.email === 'string' &&
                user.email.toLowerCase().endsWith('.invalid');
        }
        
        const mailOptions = {
            from: process.env.EMAIL_USER,
            to: user.email,
            subject: subject,
            html: `
                <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #ddd; border-radius: 10px;">
                    <h2 style="color: #1a73e8; text-align: center;">📚 Classroom Notifier</h2>
                    <p>Hello <strong>${escapeHtml(user.name)}</strong>,</p>
                    <div style="background: #f8f9fa; padding: 15px; border-radius: 5px; margin: 20px 0;">
                        ${message}
                    </div>
                    <hr>
                    <p style="color: #666; font-size: 12px; text-align: center;">
                        <a href="${escapeHtml(new URL('/settings', FRONTEND_URL).toString())}">Change notification settings</a>
                    </p>
                </div>
            `
        };
        
        await transporter.sendMail(mailOptions);
        console.log('Class reminder email sent');
        return true;
    } catch (error) {
        console.error('Email notification error:', error.message);
        return false;
    }
}

async function sendReminderOnce(userId, kind, eventDate, details, subject, message, slot) {
    const deliveryId = createReminderDeliveryId(userId, kind, eventDate, details);
    if (!(await claimReminderDelivery(deliveryId, eventDate))) return 'duplicate';
    return (await sendEmailNotification(userId, subject, message, slot)) ? 'sent' : 'failed';
}

async function runReminderJob(now = new Date(), userId = null) {
    const currentTime = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const currentDay = days[now.getDay()];
    const result = { sent: 0, duplicate: 0, failed: 0 };
    const timetableFilter = { day: currentDay };
    if (userId) timetableFilter.userId = userId;
    const allTimetables = await Timetable.find(timetableFilter);

    for (const timetable of allTimetables) {
        const slots = timetable.slots || [];
        const settings = await Setting.findOne({ userId: timetable.userId });

        if (!settings || !settings.emailEnabled) continue;

        const dayKey = currentDay.toLowerCase();
        if (!settings.activeDays[dayKey]) continue;

        for (let i = 0; i < slots.length; i++) {
            const slot = slots[i];
            if (!isTime(slot.startTime) || !isTime(slot.endTime)) continue;

            const [slotHour, slotMin] = slot.startTime.split(':').map(Number);
            const classStartTime = new Date(now);
            classStartTime.setHours(slotHour, slotMin, 0, 0);
            const minutesUntilClass = Math.round((classStartTime - now) / 60000);

            if (minutesUntilClass === settings.reminderTime && minutesUntilClass > 0) {
                const message = `
                    <h2 style="color: #667eea;">🔔 Class Reminder</h2>
                    <p><strong>📚 Subject:</strong> ${escapeHtml(slot.subject)}</p>
                    <p><strong>👨‍🏫 Faculty:</strong> ${escapeHtml(slot.faculty)}</p>
                    <p><strong>🏢 Building:</strong> ${escapeHtml(slot.building)}</p>
                    <p><strong>🚪 Room:</strong> ${escapeHtml(slot.roomNo)}</p>
                    <p><strong>⏰ Time:</strong> ${escapeHtml(slot.startTime)}</p>
                    <p><strong>🕐 Starts in:</strong> ${settings.reminderTime} minutes</p>
                `;
                const status = await sendReminderOnce(
                    timetable.userId,
                    'class-reminder',
                    now,
                    [slot.startTime, slot.endTime, slot.subject, slot.faculty, slot.building, slot.roomNo],
                    '🔔 Upcoming Class Reminder',
                    message,
                    slot
                );
                result[status] += 1;
            }

            if (slot.endTime === currentTime && i + 1 < slots.length) {
                const nextSlot = slots[i + 1];
                if (slot.roomNo !== nextSlot.roomNo) {
                    const message = `
                        <h2 style="color: #e53e3e;">🏃 Room Change Alert!</h2>
                        <p>Your next class is in a different room!</p>
                        <p><strong>📚 Next Class:</strong> ${escapeHtml(nextSlot.subject)}</p>
                        <p><strong>📍 Move from:</strong> ${escapeHtml(slot.roomNo)}</p>
                        <p><strong>🎯 To:</strong> ${escapeHtml(nextSlot.roomNo)}</p>
                        <p><strong>⏰ Time:</strong> ${escapeHtml(nextSlot.startTime)}</p>
                    `;
                    const status = await sendReminderOnce(
                        timetable.userId,
                        'room-change',
                        now,
                        [
                            slot.startTime, slot.endTime, slot.subject, slot.roomNo,
                            nextSlot.startTime, nextSlot.endTime, nextSlot.subject, nextSlot.roomNo
                        ],
                        '🏃 Room Change Notification',
                        message,
                        nextSlot
                    );
                    result[status] += 1;
                }
            }
        }
    }

    return result;
}

// ==================== CRON JOB ====================
function scheduleReminderJob() {
    return cron.schedule('* * * * *', async () => {
        try {
            await runReminderJob();
        } catch (error) {
            console.error('Cron job error:', error);
        }
    });
}

function schedulePortalDueNotificationJob() {
    return cron.schedule('0 * * * *', async () => {
        try {
            await runPortalDueNotificationJob({
                Assignment: portalModels.Assignment,
                Fee: portalModels.Fee,
                User,
                Notification: portalModels.Notification
            });
        } catch (error) {
            console.error('Portal due notification job error:', error);
        }
    });
}

function scheduleClubEventEmailJob(
    sendEmail = sendClubEventAnnouncement,
    deliveryMode = DEMO_MODE ? 'mock' : 'smtp'
) {
    return cron.schedule('* * * * *', async () => {
        if (!DEMO_MODE && (!process.env.EMAIL_USER || !process.env.EMAIL_PASS)) return;
        try {
            await runClubEventEmailJob({
                ClubEvent: portalModels.ClubEvent,
                ClubEventEmailDelivery: portalModels.ClubEventEmailDelivery,
                User,
                sendEmail,
                deliveryMode
            });
        } catch (error) {
            console.error('Club event email scheduler error:', error);
        }
    });
}

async function sendClubEventAnnouncement({ to, studentName, event }) {
    if (DEMO_MODE) {
        return sendMockClubEventAnnouncement({ to, studentName, event });
    }
    if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
        throw new Error('Email delivery is not configured');
    }
    const startsAt = new Date(event.startsAt);
    const deadline = new Date(event.registrationDeadline);
    const formattedStart = startsAt.toLocaleString('en-US', {
        dateStyle: 'long',
        timeStyle: 'short'
    });
    const formattedDeadline = deadline.toLocaleString('en-US', {
        dateStyle: 'long',
        timeStyle: 'short'
    });
    const registration = event.registrationLink
        ? `<p><strong>Registration:</strong> <a href="${escapeHtml(event.registrationLink)}">${escapeHtml(event.registrationLink)}</a></p>`
        : '<p>Register for this event in the classPulse Events dashboard.</p>';
    const info = await transporter.sendMail({
        from: process.env.EMAIL_USER,
        to,
        subject: `New club event: ${event.title.replace(/[\r\n]+/g, ' ').slice(0, 160)}`,
        text: [
            `Hello ${studentName || 'student'},`,
            '',
            event.title,
            event.description,
            `Date and time: ${formattedStart}`,
            `Venue: ${event.venue}`,
            `Registration deadline: ${formattedDeadline}`,
            event.registrationLink ? `Registration: ${event.registrationLink}` : 'Register in the classPulse Events dashboard.'
        ].join('\n'),
        html: `
            <div style="font-family:Arial,sans-serif;max-width:620px;margin:0 auto;padding:24px;color:#0f172a">
                <h1 style="font-size:22px;color:#2563eb">classPulse — Your Campus, In Sync</h1>
                <p>Hello ${escapeHtml(studentName || 'student')},</p>
                <h2 style="font-size:20px">${escapeHtml(event.title)}</h2>
                <p>${escapeHtml(event.description).replace(/\n/g, '<br>')}</p>
                <p><strong>Date and time:</strong> ${escapeHtml(formattedStart)}</p>
                <p><strong>Venue:</strong> ${escapeHtml(event.venue)}</p>
                <p><strong>Registration deadline:</strong> ${escapeHtml(formattedDeadline)}</p>
                ${registration}
            </div>
        `
    });
    if (!info.accepted || !info.accepted.length) {
        throw new Error('Mail service did not accept the recipient');
    }
    return info.messageId;
}

// ==================== SERVE REACT APP ====================
app.use(express.static(CLIENT_DIST_DIR));

app.get('/api/health', (req, res) => {
    const connected = mongoose.connection.readyState === 1;
    res.status(connected ? 200 : 503).json({
        status: connected ? 'ok' : 'unavailable',
        database: connected ? 'connected' : 'disconnected'
    });
});

app.use('/api', (req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
});

app.get('*', (req, res, next) => {
    if (req.accepts('html') && fs.existsSync(path.join(CLIENT_DIST_DIR, 'index.html'))) {
        return res.sendFile(path.join(CLIENT_DIST_DIR, 'index.html'));
    }
    return next();
});

app.use(apiErrorHandler);

// Start server
const PORT = process.env.PORT || 3000;

async function startServer() {
    await mongoose.connect(MONGODB_URI);
    console.log('Connected to MongoDB');
    if (!DEMO_MODE) {
        await User.updateMany(
            { role: { $exists: false } },
            { $set: { role: 'student' } }
        );
    }
    await ReminderDelivery.collection.createIndex(
        { createdAt: 1 },
        { expireAfterSeconds: REMINDER_DELIVERY_RETENTION_SECONDS }
    );
    const reminderJob = DEMO_MODE ? null : scheduleReminderJob();
    const portalDueNotificationJob = DEMO_MODE ? null : schedulePortalDueNotificationJob();
    const eventEmailSender = DEMO_MODE
        ? sendMockClubEventAnnouncement
        : sendClubEventAnnouncement;
    const clubEventEmailJob = DEMO_MODE || (process.env.EMAIL_USER && process.env.EMAIL_PASS)
        ? scheduleClubEventEmailJob(eventEmailSender, DEMO_MODE ? 'mock' : 'smtp')
        : null;
    if (!DEMO_MODE) {
        runPortalDueNotificationJob({
            Assignment: portalModels.Assignment,
            Fee: portalModels.Fee,
            User,
            Notification: portalModels.Notification
        }).catch(error => console.error('Initial portal due notification error:', error));
    }
    if (clubEventEmailJob) {
        runClubEventEmailJob({
            ClubEvent: portalModels.ClubEvent,
            ClubEventEmailDelivery: portalModels.ClubEventEmailDelivery,
            User,
            sendEmail: eventEmailSender,
            deliveryMode: DEMO_MODE ? 'mock' : 'smtp'
        }).catch(error => console.error('Initial club event email job error:', error));
    } else if (!DEMO_MODE) {
        console.error('Club event email delivery is paused; configure EMAIL_USER and EMAIL_PASS to process queued notices');
    }
    const server = await new Promise((resolve, reject) => {
        const listener = app.listen(PORT, () => resolve(listener));
        listener.once('error', reject);
    });
    console.log(`Server running on port ${PORT}`);
    return { server, reminderJob, portalDueNotificationJob, clubEventEmailJob };
}

if (require.main === module) {
    startServer().catch(error => {
        console.error('Unable to start classPulse. Check MongoDB connectivity and required environment settings.');
        if (error.code) console.error('Startup error code:', error.code);
        process.exitCode = 1;
    });
}

module.exports = {
    app,
    User,
    Timetable,
    Setting,
    ReminderDelivery,
    ...portalModels,
    startServer,
    sendEmailNotification,
    sendClubEventAnnouncement,
    runReminderJob,
    runClubEventEmailJob,
    runPortalDueNotificationJob,
    createReminderDeliveryId,
    claimReminderDelivery
};