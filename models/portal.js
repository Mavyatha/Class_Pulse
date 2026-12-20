const mongoose = require('mongoose');

const { Schema } = mongoose;
const objectId = Schema.Types.ObjectId;

const subjectSchema = new Schema({
    code: { type: String, required: true, trim: true, maxlength: 30 },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    department: { type: String, required: true, trim: true, maxlength: 100 },
    section: { type: String, default: '', trim: true, maxlength: 30 },
    year: { type: String, default: '', trim: true, maxlength: 20 },
    semester: { type: String, default: '', trim: true, maxlength: 20 },
    credits: { type: Number, default: 0, min: 0, max: 30 },
    facultyIds: [{ type: objectId, ref: 'User' }],
    gradingSchemeId: { type: objectId, ref: 'GradingScheme', default: null },
    active: { type: Boolean, default: true }
}, { timestamps: true });
subjectSchema.index(
    { department: 1, year: 1, semester: 1, section: 1, code: 1 },
    { unique: true }
);

const facultyProfileSchema = new Schema({
    userId: { type: objectId, ref: 'User', required: true, unique: true },
    employeeId: { type: String, trim: true, maxlength: 50, default: '' },
    title: { type: String, trim: true, maxlength: 100, default: '' },
    department: { type: String, required: true, trim: true, maxlength: 100 }
}, { timestamps: true });
facultyProfileSchema.index(
    { employeeId: 1 },
    { unique: true, partialFilterExpression: { employeeId: { $type: 'string', $gt: '' } } }
);

const departmentSchema = new Schema({
    name: { type: String, required: true, trim: true, maxlength: 100, unique: true },
    code: { type: String, required: true, trim: true, maxlength: 20, unique: true },
    active: { type: Boolean, default: true }
}, { timestamps: true });

const sectionSchema = new Schema({
    departmentId: { type: objectId, ref: 'Department', required: true },
    name: { type: String, required: true, trim: true, maxlength: 30 },
    year: { type: String, required: true, trim: true, maxlength: 20 },
    semester: { type: String, required: true, trim: true, maxlength: 20 },
    active: { type: Boolean, default: true }
}, { timestamps: true });
sectionSchema.index({ departmentId: 1, year: 1, semester: 1, name: 1 }, { unique: true });

const attendanceSchema = new Schema({
    studentId: { type: objectId, ref: 'User', required: true },
    subjectId: { type: objectId, ref: 'Subject', required: true },
    date: { type: Date, required: true },
    sessionKey: { type: String, required: true, trim: true, maxlength: 40, default: 'default' },
    status: { type: String, enum: ['present', 'absent', 'excused'], required: true },
    markedBy: { type: objectId, ref: 'User', required: true },
    note: { type: String, trim: true, maxlength: 500, default: '' }
}, { timestamps: true });
attendanceSchema.index({ studentId: 1, subjectId: 1, date: 1, sessionKey: 1 }, { unique: true });
attendanceSchema.index({ subjectId: 1, date: 1, status: 1 });

const markSchema = new Schema({
    studentId: { type: objectId, ref: 'User', required: true },
    subjectId: { type: objectId, ref: 'Subject', required: true },
    semester: { type: String, required: true, trim: true, maxlength: 20 },
    category: {
        type: String,
        enum: ['sessional1', 'sessional2', 'assignment', 'quiz', 'midterm', 'semester'],
        required: true
    },
    label: { type: String, required: true, trim: true, maxlength: 100 },
    obtained: { type: Number, required: true, min: 0 },
    maximum: { type: Number, required: true, min: 0.01 },
    published: { type: Boolean, default: false },
    enteredBy: { type: objectId, ref: 'User', required: true }
}, { timestamps: true });
markSchema.index(
    { studentId: 1, subjectId: 1, semester: 1, category: 1, label: 1 },
    { unique: true }
);

const gradingSchemeSchema = new Schema({
    name: { type: String, required: true, trim: true, maxlength: 100 },
    department: { type: String, default: '', trim: true, maxlength: 100 },
    grades: [{
        grade: { type: String, required: true, trim: true, maxlength: 10 },
        minimumPercentage: { type: Number, required: true, min: 0, max: 100 },
        gradePoints: { type: Number, required: true, min: 0, max: 10 }
    }],
    active: { type: Boolean, default: true }
}, { timestamps: true });
gradingSchemeSchema.index({ department: 1, name: 1 }, { unique: true });
gradingSchemeSchema.index(
    { department: 1 },
    { unique: true, partialFilterExpression: { active: true } }
);

const feeSchema = new Schema({
    studentId: { type: objectId, ref: 'User', required: true },
    semester: { type: String, required: true, trim: true, maxlength: 20 },
    currency: { type: String, required: true, uppercase: true, match: /^[A-Z]{3}$/ },
    items: [{
        description: { type: String, required: true, trim: true, maxlength: 120 },
        amount: { type: Number, required: true, min: 0 }
    }],
    totalAmount: { type: Number, required: true, min: 0.01 },
    paidAmount: { type: Number, default: 0, min: 0 },
    dueAt: { type: Date, required: true },
    createdBy: { type: objectId, ref: 'User', required: true },
    note: { type: String, trim: true, maxlength: 500, default: '' }
}, { timestamps: true });
feeSchema.index({ studentId: 1, semester: 1, dueAt: 1 });

const paymentSchema = new Schema({
    feeId: { type: objectId, ref: 'Fee', required: true },
    studentId: { type: objectId, ref: 'User', required: true },
    amount: { type: Number, required: true, min: 0.01 },
    currency: { type: String, required: true, uppercase: true, match: /^[A-Z]{3}$/ },
    reference: { type: String, trim: true, maxlength: 100, default: '' },
    status: { type: String, enum: ['pending', 'verified', 'rejected'], default: 'pending' },
    receiptFileId: { type: objectId, default: null },
    recordedBy: { type: objectId, ref: 'User', required: true },
    verifiedBy: { type: objectId, ref: 'User', default: null },
    verifiedAt: { type: Date, default: null },
    note: { type: String, trim: true, maxlength: 500, default: '' }
}, { timestamps: true });
paymentSchema.index({ feeId: 1, studentId: 1, createdAt: -1 });

const assignmentSchema = new Schema({
    subjectId: { type: objectId, ref: 'Subject', required: true },
    createdBy: { type: objectId, ref: 'User', required: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, required: true, trim: true, maxlength: 10000 },
    instructions: { type: String, trim: true, maxlength: 10000, default: '' },
    dueAt: { type: Date, required: true },
    allowResubmission: { type: Boolean, default: false },
    maximumMarks: { type: Number, required: true, min: 0.01 },
    referenceFileIds: [{ type: objectId }],
    published: { type: Boolean, default: true }
}, { timestamps: true });
assignmentSchema.index({ subjectId: 1, dueAt: 1, published: 1 });

const submissionSchema = new Schema({
    assignmentId: { type: objectId, ref: 'Assignment', required: true },
    studentId: { type: objectId, ref: 'User', required: true },
    fileId: { type: objectId, required: true },
    submittedAt: { type: Date, required: true, default: Date.now },
    version: { type: Number, required: true, min: 1, default: 1 },
    marks: { type: Number, min: 0, default: null },
    feedback: { type: String, trim: true, maxlength: 5000, default: '' },
    evaluatedBy: { type: objectId, ref: 'User', default: null },
    evaluatedAt: { type: Date, default: null }
}, { timestamps: true });
submissionSchema.index({ assignmentId: 1, studentId: 1 }, { unique: true });
submissionSchema.index({ studentId: 1, submittedAt: -1 });

const announcementSchema = new Schema({
    title: { type: String, required: true, trim: true, maxlength: 160 },
    body: { type: String, required: true, trim: true, maxlength: 10000 },
    audience: { type: String, enum: ['all', 'department', 'section', 'subject'], required: true },
    department: { type: String, trim: true, maxlength: 100, default: '' },
    section: { type: String, trim: true, maxlength: 30, default: '' },
    year: { type: String, trim: true, maxlength: 20, default: '' },
    semester: { type: String, trim: true, maxlength: 20, default: '' },
    subjectId: { type: objectId, ref: 'Subject', default: null },
    publishedBy: { type: objectId, ref: 'User', required: true },
    publishedAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, default: null }
}, { timestamps: true });
announcementSchema.index({ audience: 1, department: 1, year: 1, semester: 1, section: 1, publishedAt: -1 });

const notificationSchema = new Schema({
    userId: { type: objectId, ref: 'User', required: true },
    category: {
        type: String,
        enum: ['announcement', 'assignment', 'attendance', 'marks', 'fee', 'system'],
        required: true
    },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    body: { type: String, required: true, trim: true, maxlength: 2000 },
    relatedType: { type: String, trim: true, maxlength: 40, default: '' },
    relatedId: { type: objectId, default: null },
    dedupeKey: { type: String, trim: true, maxlength: 200, default: undefined },
    readAt: { type: Date, default: null }
}, { timestamps: true });
notificationSchema.index({ userId:  1, readAt: 1, createdAt: -1 });
notificationSchema.index(
    { userId: 1, dedupeKey: 1 },
    { unique: true, partialFilterExpression: { dedupeKey: { $type: 'string' } } }
);

const clubSchema = new Schema({
    name: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, required: true, trim: true, maxlength: 5000 },
    logoUrl: { type: String, trim: true, maxlength: 2048, default: '' },
    coordinatorId: { type: objectId, ref: 'User', required: true },
    active: { type: Boolean, default: true },
    createdBy: { type: objectId, ref: 'User', required: true }
}, { timestamps: true });
clubSchema.index({ coordinatorId: 1, active: 1 });
clubSchema.index({ name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });

const clubMembershipSchema = new Schema({
    clubId: { type: objectId, ref: 'Club', required: true },
    studentId: { type: objectId, ref: 'User', required: true },
    active: { type: Boolean, default: true },
    joinedAt: { type: Date, default: Date.now }
}, { timestamps: true });
clubMembershipSchema.index({ clubId: 1, studentId: 1 }, { unique: true });
clubMembershipSchema.index({ studentId: 1, active: 1 });

const clubEventSchema = new Schema({
    clubId: { type: objectId, ref: 'Club', required: true },
    createdBy: { type: objectId, ref: 'User', required: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, required: true, trim: true, maxlength: 10000 },
    startsAt: { type: Date, required: true },
    venue: { type: String, required: true, trim: true, maxlength: 200 },
    registrationDeadline: { type: Date, required: true },
    capacity: { type: Number, min: 1, max: 100000, default: null },
    registrationLink: { type: String, trim: true, maxlength: 2048, default: '' },
    status: { type: String, enum: ['draft', 'published'], default: 'draft' },
    deletedAt: { type: Date, default: null },
    registrationCount: { type: Number, default: 0, min: 0 },
    emailNotificationStatus: {
        type: String,
        enum: ['not_queued', 'queued', 'processing', 'sent', 'sent_with_failures'],
        default: 'not_queued'
    },
    emailEnqueuedAt: { type: Date, default: null },
    emailCursorId: { type: objectId, default: null },
    emailLockToken: { type: String, default: '' },
    emailLockUntil: { type: Date, default: null },
    emailRecipientCount: { type: Number, default: 0, min: 0 },
    emailSentCount: { type: Number, default: 0, min: 0 },
    emailFailedCount: { type: Number, default: 0, min: 0 },
    emailCompletedAt: { type: Date, default: null }
}, { timestamps: true });
clubEventSchema.index({ clubId: 1, status: 1, startsAt: 1, deletedAt: 1 });
clubEventSchema.index({ status: 1, emailNotificationStatus: 1, emailLockUntil: 1 });

const clubEventRegistrationSchema = new Schema({
    eventId: { type: objectId, ref: 'ClubEvent', required: true },
    studentId: { type: objectId, ref: 'User', required: true },
    status: { type: String, enum: ['registered', 'cancelled'], default: 'registered' },
    registeredAt: { type: Date, default: Date.now },
    attendedAt: { type: Date, default: null }
}, { timestamps: true });
clubEventRegistrationSchema.index({ eventId: 1, studentId: 1 }, { unique: true });
clubEventRegistrationSchema.index({ studentId: 1, status: 1, registeredAt: -1 });
clubEventRegistrationSchema.index({ eventId: 1, status: 1, attendedAt: 1 });

const clubEventEmailDeliverySchema = new Schema({
    eventId: { type: objectId, ref: 'ClubEvent', required: true },
    studentId: { type: objectId, ref: 'User', required: true },
    status: { type: String, enum: ['pending', 'sending', 'sent', 'failed'], default: 'pending' },
    deliveryMode: { type: String, enum: ['smtp', 'mock'], default: 'smtp' },
    attempts: { type: Number, default: 0, min: 0 },
    lastError: { type: String, trim: true, maxlength: 500, default: '' },
    sentAt: { type: Date, default: null }
}, { timestamps: true });
clubEventEmailDeliverySchema.index({ eventId: 1, studentId: 1 }, { unique: true });
clubEventEmailDeliverySchema.index({ eventId: 1, status: 1, createdAt: 1 });

function model(name, schema) {
    return mongoose.models[name] || mongoose.model(name, schema);
}

module.exports = {
    Subject: model('Subject', subjectSchema),
    FacultyProfile: model('FacultyProfile', facultyProfileSchema),
    Department: model('Department', departmentSchema),
    Section: model('Section', sectionSchema),
    Attendance: model('Attendance', attendanceSchema),
    Mark: model('Mark', markSchema),
    GradingScheme: model('GradingScheme', gradingSchemeSchema),
    Fee: model('Fee', feeSchema),
    Payment: model('Payment', paymentSchema),
    Assignment: model('Assignment', assignmentSchema),
    Submission: model('Submission', submissionSchema),
    Announcement: model('Announcement', announcementSchema),
    Notification: model('Notification', notificationSchema),
    Club: model('Club', clubSchema),
    ClubMembership: model('ClubMembership', clubMembershipSchema),
    ClubEvent: model('ClubEvent', clubEventSchema),
    ClubEventRegistration: model('ClubEventRegistration', clubEventRegistrationSchema),
    ClubEventEmailDelivery: model('ClubEventEmailDelivery', clubEventEmailDeliverySchema)
};
