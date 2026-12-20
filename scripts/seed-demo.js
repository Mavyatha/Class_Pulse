require('dotenv').config();

const crypto = require('crypto');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { assertDemoDatabaseUri, sameMongoTarget } = require('../services/demoDatabase');
const { storeFile, getGridFsBucket } = require('../services/fileStorage');

const PASSWORD_POLICY = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z\d]).{8,}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

function getSeedConfiguration(env = process.env) {
    if (env.NODE_ENV === 'production') {
        throw new Error('Demo seeding and reset are disabled when NODE_ENV is production');
    }
    if (!env.DEMO_MONGODB_URI) {
        throw new Error('Set DEMO_MONGODB_URI to a dedicated database ending in _demo');
    }
    if (!env.DEMO_SEED_PASSWORD || !PASSWORD_POLICY.test(env.DEMO_SEED_PASSWORD)) {
        throw new Error('Set DEMO_SEED_PASSWORD to at least 8 characters with upper, lower, number, and symbol');
    }

    const databaseName = assertDemoDatabaseUri(env.DEMO_MONGODB_URI);
    if (env.MONGODB_TEST_URI && sameMongoTarget(env.DEMO_MONGODB_URI, env.MONGODB_TEST_URI)) {
        throw new Error('DEMO_MONGODB_URI must point to a separate database from MONGODB_TEST_URI');
    }
    if (env.MONGODB_URI && sameMongoTarget(env.DEMO_MONGODB_URI, env.MONGODB_URI) &&
        env.CLASSPULSE_DEMO_MODE !== 'true') {
        throw new Error('Refusing to seed the application database; explicitly enable demo mode to use that target');
    }
    return { uri: env.DEMO_MONGODB_URI, databaseName, password: env.DEMO_SEED_PASSWORD };
}

function createPdf(label) {
    const objects = [
        '<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 180] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
        `<< /Length ${Buffer.byteLength(`BT /F1 12 Tf 32 100 Td (${label.replace(/[()\\]/g, '')}) Tj ET`, 'ascii')} >>\nstream\nBT /F1 12 Tf 32 100 Td (${label.replace(/[()\\]/g, '')}) Tj ET\nendstream`,
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
    ];
    let output = '%PDF-1.4\n';
    const offsets = [0];
    for (let index = 0; index < objects.length; index += 1) {
        offsets.push(Buffer.byteLength(output, 'ascii'));
        output += `${index + 1} 0 obj\n${objects[index]}\nendobj\n`;
    }
    const xrefOffset = Buffer.byteLength(output, 'ascii');
    output += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (const offset of offsets.slice(1)) {
        output += `${String(offset).padStart(10, '0')} 00000 n \n`;
    }
    output += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
    return Buffer.from(output, 'ascii');
}

function buildDemoData(runId, passwordHash, models, now = new Date()) {
    const records = {};
    const files = [];
    const add = (modelName, value) => {
        const record = { _id: new mongoose.Types.ObjectId(), ...value };
        (records[modelName] ||= []).push(record);
        return record;
    };
    const addPdf = (filename, purpose, metadata, label) => {
        const file = {
            id: new mongoose.Types.ObjectId(),
            filename,
            contentType: 'application/pdf',
            metadata: { ...metadata, purpose, demoRunId: runId },
            buffer: createPdf(label)
        };
        files.push(file);
        return file.id;
    };
    const runTag = runId.slice(0, 8).toUpperCase();
    const departmentNames = ['Computer Science', 'Electrical Engineering', 'Business Studies'];
    const departments = departmentNames.map((name, index) => add('Department', {
        name: `Demo ${name} ${runTag}`,
        code: `D${['CS', 'EE', 'BS'][index]}-${runTag}`,
        active: true
    }));

    const sections = new Map();
    for (let departmentIndex = 0; departmentIndex < departments.length; departmentIndex += 1) {
        for (let year = 1; year <= 4; year += 1) {
            for (const semester of [String(year * 2 - 1), String(year * 2)]) {
                for (const sectionName of ['A', 'B']) {
                    const section = add('Section', {
                        departmentId: departments[departmentIndex]._id,
                        name: sectionName,
                        year: String(year),
                        semester,
                        active: true
                    });
                    sections.set(`${departmentIndex}:${year}:${semester}:${sectionName}`, section);
                }
            }
        }
    }

    const admin = add('User', {
        name: 'Demo Administrator',
        rollNumber: `DEMO-${runTag}-ADMIN`,
        email: `admin.${runId}@classpulse.invalid`,
        password: passwordHash,
        year: '0',
        semester: '0',
        department: departments[0].name,
        section: '',
        role: 'admin'
    });
    const coordinator = add('User', {
        name: 'Demo Club Coordinator',
        rollNumber: `DEMO-${runTag}-COORD`,
        email: `coordinator.${runId}@classpulse.invalid`,
        password: passwordHash,
        year: '0',
        semester: '0',
        department: departments[0].name,
        section: '',
        role: 'clubCoordinator'
    });

    const facultyNames = [
        'Avery Morgan', 'Jordan Lee', 'Taylor Patel',
        'Casey Kim', 'Riley Chen', 'Morgan Shah'
    ];
    const facultyByDepartment = departments.map(() => []);
    const faculty = facultyNames.map((name, index) => {
        const departmentIndex = index % departments.length;
        const user = add('User', {
            name,
            rollNumber: `DEMO-${runTag}-FAC-${String(index + 1).padStart(2, '0')}`,
            email: `faculty${String(index + 1).padStart(2, '0')}.${runId}@classpulse.invalid`,
            password: passwordHash,
            year: '0',
            semester: '0',
            department: departments[departmentIndex].name,
            section: '',
            role: 'faculty'
        });
        facultyByDepartment[departmentIndex].push(user);
        add('FacultyProfile', {
            userId: user._id,
            employeeId: `DEMO-${runTag}-E${String(index + 1).padStart(3, '0')}`,
            title: ['Lecturer', 'Senior Lecturer', 'Assistant Professor'][index % 3],
            department: departments[departmentIndex].name
        });
        return user;
    });

    const students = [];
    const givenNames = ['Alex', 'Sam', 'Jamie', 'Robin', 'Drew', 'Skyler', 'Cameron', 'Quinn', 'Reese', 'Ari'];
    const familyNames = ['Rivera', 'Park', 'Nguyen', 'Brooks', 'Singh', 'Carter', 'Diaz', 'Bennett', 'Kim', 'Patel'];
    for (let index = 0; index < 25; index += 1) {
        const departmentIndex = index % departments.length;
        const year = 1 + (index % 4);
        const semester = String((year - 1) * 2 + (Math.floor(index / 4) % 2) + 1);
        const sectionName = Math.floor(index / 3) % 2 ? 'B' : 'A';
        const student = add('User', {
            name: `${givenNames[index % givenNames.length]} ${familyNames[(index * 3) % familyNames.length]}`,
            rollNumber: `DEMO-${runTag}-S${String(index + 1).padStart(3, '0')}`,
            email: `student${String(index + 1).padStart(2, '0')}.${runId}@classpulse.invalid`,
            password: passwordHash,
            year: String(year),
            semester,
            department: departments[departmentIndex].name,
            section: sectionName,
            role: 'student'
        });
        students.push({ ...student, demoIndex: index, departmentIndex });
        if (!sections.has(`${departmentIndex}:${year}:${semester}:${sectionName}`)) {
            throw new Error('A generated student does not have a matching demo section');
        }
        add('Setting', {
            userId: student._id,
            emailEnabled: false,
            reminderTime: 10,
            activeDays: {
                monday: true, tuesday: true, wednesday: true, thursday: true,
                friday: true, saturday: false, sunday: false
            }
        });
    }

    const gradingSchemes = departments.map((department) => add('GradingScheme', {
        name: `Demo grading scale ${runTag}`,
        department: department.name,
        active: true,
        grades: [
            { grade: 'A+', minimumPercentage: 90, gradePoints: 10 },
            { grade: 'A', minimumPercentage: 80, gradePoints: 9 },
            { grade: 'B', minimumPercentage: 70, gradePoints: 8 },
            { grade: 'C', minimumPercentage: 60, gradePoints: 7 },
            { grade: 'D', minimumPercentage: 50, gradePoints: 6 },
            { grade: 'E', minimumPercentage: 40, gradePoints: 5 },
            { grade: 'F', minimumPercentage: 0, gradePoints: 0 }
        ]
    }));

    const subjectTitles = [
        ['Programming Fundamentals', 'Data Structures', 'Database Systems', 'Web Development'],
        ['Circuit Analysis', 'Digital Systems', 'Signal Processing', 'Power Electronics'],
        ['Business Communication', 'Accounting Principles', 'Marketing Strategy', 'Operations Management']
    ];
    const subjectsByDepartment = departments.map((department, departmentIndex) =>
        subjectTitles[departmentIndex].map((name, subjectIndex) => add('Subject', {
            code: `D${['CS', 'EE', 'BS'][departmentIndex]}${subjectIndex + 1}-${runTag}`,
            name,
            department: department.name,
            year: '',
            semester: '',
            section: '',
            credits: 3 + (subjectIndex % 2),
            facultyIds: facultyByDepartment[departmentIndex].map((member) => member._id),
            gradingSchemeId: gradingSchemes[departmentIndex]._id,
            active: true
        }))
    );

    const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
    const periods = [
        ['09:00', '09:50'],
        ['11:00', '11:50'],
        ['14:00', '14:50']
    ];
    for (const student of students) {
        for (let dayIndex = 0; dayIndex < weekdays.length; dayIndex += 1) {
            const slots = periods.map(([startTime, endTime], periodIndex) => {
                const subjectIndex = (dayIndex + periodIndex) % 4;
                const subject = subjectsByDepartment[student.departmentIndex][subjectIndex];
                const instructor = facultyByDepartment[student.departmentIndex][subjectIndex % 2];
                return {
                    startTime,
                    endTime,
                    subject: subject.name,
                    faculty: instructor.name,
                    building: `Building ${student.departmentIndex + 1}`,
                    roomNo: `${student.departmentIndex + 1}${String(201 + periodIndex).slice(-3)}`
                };
            });
            add('Timetable', { userId: student._id, day: weekdays[dayIndex], slots });
        }
    }

    const attendanceCounts = new Map();
    for (const student of students) {
        const studentSubjects = subjectsByDepartment[student.departmentIndex];
        for (let subjectIndex = 0; subjectIndex < studentSubjects.length; subjectIndex += 1) {
            let present = 0;
            let absent = 0;
            for (let sessionIndex = 0; sessionIndex < 12; sessionIndex += 1) {
                const absentCount = (student.demoIndex + subjectIndex * 2) % 7;
                const isExcused = sessionIndex === 11 && student.demoIndex % 8 === 0;
                const status = isExcused
                    ? 'excused'
                    : sessionIndex < absentCount ? 'absent' : 'present';
                if (status === 'present') present += 1;
                if (status === 'absent') absent += 1;
                const date = new Date(now.getTime() - (11 - sessionIndex) * 7 * DAY_MS);
                add('Attendance', {
                    studentId: student._id,
                    subjectId: studentSubjects[subjectIndex]._id,
                    date,
                    sessionKey: 'LECTURE',
                    status,
                    markedBy: facultyByDepartment[student.departmentIndex][subjectIndex % 2]._id,
                    note: status === 'present' &&
                        (student.demoIndex + sessionIndex + subjectIndex) % 13 === 0
                        ? 'Arrived after the scheduled start'
                        : ''
                });
            }
            attendanceCounts.set(`${student._id}:${studentSubjects[subjectIndex]._id}`, { present, absent });
        }
    }

    const assessmentCategories = ['sessional1', 'sessional2', 'assignment', 'quiz', 'midterm', 'semester'];
    for (const student of students) {
        for (let subjectIndex = 0; subjectIndex < subjectsByDepartment[student.departmentIndex].length; subjectIndex += 1) {
            const subject = subjectsByDepartment[student.departmentIndex][subjectIndex];
            for (let categoryIndex = 0; categoryIndex < assessmentCategories.length; categoryIndex += 1) {
                const percentage = Math.max(25, Math.min(
                    99,
                    35 + (student.demoIndex % 5) * 13 + subjectIndex * 2 - categoryIndex
                ));
                add('Mark', {
                    studentId: student._id,
                    subjectId: subject._id,
                    semester: student.semester,
                    category: assessmentCategories[categoryIndex],
                    label: `${assessmentCategories[categoryIndex]} ${runTag}`,
                    obtained: percentage,
                    maximum: 100,
                    published: categoryIndex !== 5 || student.demoIndex % 4 !== 0,
                    enteredBy: facultyByDepartment[student.departmentIndex][subjectIndex % 2]._id
                });
            }
        }
    }

    const feesByStudent = new Map();
    const paymentsByFee = new Map();
    for (const student of students) {
        for (let feeIndex = 0; feeIndex < 2; feeIndex += 1) {
            const totalAmount = 1200 + student.departmentIndex * 100 + feeIndex * 250;
            const paidFraction = [1, 0.4, 0][(student.demoIndex + feeIndex) % 3];
            const paidAmount = Math.round(totalAmount * paidFraction * 100) / 100;
            const fee = add('Fee', {
                studentId: student._id,
                semester: feeIndex === 0 ? student.semester : `S${Number(student.semester) + 1}`,
                currency: 'USD',
                items: [
                    { description: 'Tuition', amount: 700 },
                    { description: 'Student services', amount: 300 },
                    { description: 'Laboratory and campus services', amount: totalAmount - 1000 }
                ],
                totalAmount,
                paidAmount,
                dueAt: new Date(now.getTime() + ((student.demoIndex + feeIndex) % 2 ? 18 : -9) * DAY_MS),
                createdBy: admin._id,
                note: `Demo fee record ${runTag}`
            });
            feesByStudent.set(`${student._id}:${feeIndex}`, fee);
            const feePayments = [];
            if (paidAmount > 0) {
                const payment = add('Payment', {
                    feeId: fee._id,
                    studentId: student._id,
                    amount: paidAmount,
                    currency: fee.currency,
                    reference: `DEMO-VERIFIED-${runTag}-${student.demoIndex + 1}-${feeIndex + 1}`,
                    status: 'verified',
                    recordedBy: student._id,
                    verifiedBy: admin._id,
                    verifiedAt: new Date(now.getTime() - (student.demoIndex + 1) * DAY_MS),
                    note: 'Demo payment marked verified'
                });
                if ((student.demoIndex + feeIndex) % 4 === 0) {
                    payment.receiptFileId = addPdf(
                        `demo-receipt-${runTag}-${student.demoIndex + 1}-${feeIndex + 1}.pdf`,
                        'fee-receipt',
                        { ownerId: String(student._id), paymentId: String(payment._id) },
                        `Demo payment receipt ${runTag}`
                    );
                }
                feePayments.push(payment);
            }
            if (paidAmount < totalAmount && (student.demoIndex + feeIndex) % 3 === 0) {
                const pendingAmount = Math.min(75, totalAmount - paidAmount);
                const payment = add('Payment', {
                    feeId: fee._id,
                    studentId: student._id,
                    amount: pendingAmount,
                    currency: fee.currency,
                    reference: `DEMO-PENDING-${runTag}-${student.demoIndex + 1}-${feeIndex + 1}`,
                    status: 'pending',
                    recordedBy: student._id,
                    note: 'Demo payment awaiting verification'
                });
                if ((student.demoIndex + feeIndex) % 5 === 0) {
                    payment.receiptFileId = addPdf(
                        `demo-pending-receipt-${runTag}-${student.demoIndex + 1}-${feeIndex + 1}.pdf`,
                        'fee-receipt',
                        { ownerId: String(student._id), paymentId: String(payment._id) },
                        `Demo pending receipt ${runTag}`
                    );
                }
                feePayments.push(payment);
            }
            paymentsByFee.set(String(fee._id), feePayments);
        }
    }

    const assignmentRecords = [];
    const submissions = [];
    for (let departmentIndex = 0; departmentIndex < departments.length; departmentIndex += 1) {
        const departmentStudents = students.filter((student) => student.departmentIndex === departmentIndex);
        for (let subjectIndex = 0; subjectIndex < subjectsByDepartment[departmentIndex].length; subjectIndex += 1) {
            const subject = subjectsByDepartment[departmentIndex][subjectIndex];
            const instructor = facultyByDepartment[departmentIndex][subjectIndex % 2];
            for (let assignmentIndex = 0; assignmentIndex < 3; assignmentIndex += 1) {
                const dueAt = new Date(now.getTime() + [-10, 12, -2][assignmentIndex] * DAY_MS);
                const assignment = add('Assignment', {
                    subjectId: subject._id,
                    createdBy: instructor._id,
                    title: `${subject.code} ${['Research brief', 'Practice set', 'Course project'][assignmentIndex]}`,
                    description: `A sample ${subject.name.toLowerCase()} assignment for testing the full submission and evaluation workflow.`,
                    instructions: 'Submit a PDF containing your work and supporting notes.',
                    dueAt,
                    allowResubmission: assignmentIndex === 1,
                    maximumMarks: 100,
                    referenceFileIds: [],
                    published: true
                });
                assignment.referenceFileIds.push(addPdf(
                    `demo-reference-${runTag}-${String(assignment._id).slice(-6)}.pdf`,
                    'assignment',
                    {
                        ownerId: String(instructor._id),
                        subjectId: String(subject._id),
                        assignmentId: String(assignment._id)
                    },
                    `Reference material for ${subject.name}`
                ));
                assignmentRecords.push(assignment);

                for (const student of departmentStudents) {
                    const shouldSubmit = assignmentIndex === 0
                        ? (student.demoIndex + subjectIndex) % 5 !== 0
                        : assignmentIndex === 1
                            ? (student.demoIndex + subjectIndex) % 4 === 0
                            : (student.demoIndex + subjectIndex) % 3 !== 0;
                    if (!shouldSubmit) continue;

                    const late = assignmentIndex !== 1 &&
                        (student.demoIndex + subjectIndex) % 4 === 0;
                    const submittedAt = assignmentIndex === 1
                        ? new Date(now.getTime() - (student.demoIndex % 3) * DAY_MS)
                        : new Date(dueAt.getTime() + (late ? DAY_MS : -DAY_MS));
                    const isEvaluated = (student.demoIndex + assignmentIndex) % 2 === 0;
                    const submission = add('Submission', {
                        assignmentId: assignment._id,
                        studentId: student._id,
                        fileId: addPdf(
                            `demo-submission-${runTag}-${String(student._id).slice(-5)}-${String(assignment._id).slice(-5)}.pdf`,
                            'submission',
                            {
                                ownerId: String(student._id),
                                subjectId: String(subject._id),
                                assignmentId: String(assignment._id)
                            },
                            `Sample submission from ${student.name}`
                        ),
                        submittedAt,
                        version: 1,
                        marks: isEvaluated ? 58 + ((student.demoIndex * 7 + subjectIndex) % 41) : null,
                        feedback: isEvaluated ? 'Clear structure; review the supporting examples.' : '',
                        evaluatedBy: isEvaluated ? instructor._id : null,
                        evaluatedAt: isEvaluated ? new Date(submittedAt.getTime() + DAY_MS) : null
                    });
                    submissions.push(submission);
                }
            }
        }
    }

    const announcements = [
        add('Announcement', {
            title: `Demo campus welcome ${runTag}`,
            body: 'Welcome to the sample campus portal. This announcement is synthetic demo content.',
            audience: 'all',
            publishedBy: admin._id,
            publishedAt: new Date(now.getTime() - DAY_MS)
        }),
        ...departments.map((department) => add('Announcement', {
            title: `Demo department update ${runTag}`,
            body: `An example department notice for ${department.name}.`,
            audience: 'department',
            department: department.name,
            publishedBy: admin._id,
            publishedAt: now
        }))
    ];

    const notifications = [];
    const addNotification = (student, value) => {
        const notification = add('Notification', {
            userId: student._id,
            readAt: student.demoIndex % 4 === 0 ? new Date(now.getTime() - DAY_MS) : null,
            ...value
        });
        notifications.push(notification);
        return notification;
    };

    for (const student of students) {
        addNotification(student, {
            category: 'announcement',
            title: announcements[0].title,
            body: announcements[0].body,
            relatedType: 'announcement',
            relatedId: announcements[0]._id,
            dedupeKey: `demo:${runId}:announcement:${student._id}`
        });
        const upcomingAssignment = assignmentRecords.find((assignment) =>
            assignment.subjectId &&
            String(assignment.subjectId) === String(subjectsByDepartment[student.departmentIndex][0]._id) &&
            assignment.dueAt > now
        );
        if (upcomingAssignment) {
            addNotification(student, {
                category: 'assignment',
                title: 'Upcoming demo assignment deadline',
                body: `${upcomingAssignment.title} is due ${upcomingAssignment.dueAt.toLocaleDateString()}.`,
                relatedType: 'assignment',
                relatedId: upcomingAssignment._id,
                dedupeKey: `demo:${runId}:assignment:${student._id}`
            });
        }
        for (let feeIndex = 0; feeIndex < 2; feeIndex += 1) {
            const fee = feesByStudent.get(`${student._id}:${feeIndex}`);
            if (fee.paidAmount >= fee.totalAmount) continue;
            addNotification(student, {
                category: 'fee',
                title: `Demo fee balance for semester ${fee.semester}`,
                body: `A balance of USD ${(fee.totalAmount - fee.paidAmount).toFixed(2)} remains on this sample fee record.`,
                relatedType: 'fee',
                relatedId: fee._id,
                dedupeKey: `demo:${runId}:fee:${fee._id}`
            });
        }
        for (const subject of subjectsByDepartment[student.departmentIndex]) {
            const counts = attendanceCounts.get(`${student._id}:${subject._id}`);
            const conducted = counts.present + counts.absent;
            if (conducted && counts.present / conducted < 0.75) {
                const needed = Math.ceil((0.75 * conducted - counts.present) / 0.25);
                addNotification(student, {
                    category: 'attendance',
                    title: `Attendance below 75%: ${subject.name}`,
                    body: `Your attendance is ${(counts.present / conducted * 100).toFixed(1)}%. Attend the next ${needed} consecutive classes in this subject to reach 75%.`,
                    relatedType: 'subject',
                    relatedId: subject._id,
                    dedupeKey: `attendance-shortage:${subject._id}:${student._id}:${now.toISOString().slice(0, 7)}`
                });
            }
        }
    }

    const clubNames = ['Robotics Guild', 'Creative Arts Collective', 'Green Campus Network', 'Debate Society', 'Community Outreach'];
    const clubs = clubNames.map((name) => add('Club', {
        name: `Demo ${name} ${runTag}`,
        description: `A sample ${name.toLowerCase()} club used to explore membership and event management.`,
        logoUrl: '',
        coordinatorId: coordinator._id,
        createdBy: coordinator._id,
        active: true
    }));
    for (const student of students) {
        const membershipCount = 1 + (student.demoIndex % 3);
        for (let offset = 0; offset < membershipCount; offset += 1) {
            const clubIndex = (student.demoIndex + offset) % clubs.length;
            add('ClubMembership', {
                clubId: clubs[clubIndex]._id,
                studentId: student._id,
                active: true,
                joinedAt: new Date(now.getTime() - (student.demoIndex + offset + 1) * DAY_MS)
            });
        }
    }

    const events = [];
    for (let clubIndex = 0; clubIndex < clubs.length; clubIndex += 1) {
        for (let eventIndex = 0; eventIndex < 3; eventIndex += 1) {
            const isPast = eventIndex === 1;
            const startsAt = new Date(now.getTime() + (isPast ? -14 : 30 + clubIndex * 3) * DAY_MS);
            const registrationDeadline = new Date(startsAt.getTime() - 7 * DAY_MS);
            const isMockNotified = eventIndex === 0;
            const event = add('ClubEvent', {
                clubId: clubs[clubIndex]._id,
                createdBy: coordinator._id,
                title: `${clubs[clubIndex].name}: ${['Open House', 'Campus Showcase', 'Planning Session'][eventIndex]}`,
                description: `A synthetic ${isPast ? 'completed' : 'upcoming'} demo event for club members and guests.`,
                startsAt: eventIndex === 2 ? new Date(now.getTime() + 45 * DAY_MS) : startsAt,
                venue: `Campus Hall ${clubIndex + 1}`,
                registrationDeadline: eventIndex === 2
                    ? new Date(now.getTime() + 35 * DAY_MS)
                    : registrationDeadline,
                capacity: 100,
                registrationLink: `https://events.example.invalid/${runId}/${clubIndex + 1}/${eventIndex + 1}`,
                status: eventIndex === 2 ? 'draft' : 'published',
                deletedAt: null,
                registrationCount: 0,
                emailNotificationStatus: isMockNotified ? 'sent' : 'not_queued',
                emailRecipientCount: isMockNotified ? students.length : 0,
                emailSentCount: isMockNotified ? students.length : 0,
                emailFailedCount: 0,
                emailCompletedAt: isMockNotified ? now : null
            });
            events.push({ event, clubIndex, eventIndex });

            if (event.status === 'published') {
                for (let offset = 0; offset < 12; offset += 1) {
                    const student = students[(clubIndex * 4 + offset) % students.length];
                    const isCancelled = offset % 7 === 0;
                    add('ClubEventRegistration', {
                        eventId: event._id,
                        studentId: student._id,
                        status: isCancelled ? 'cancelled' : 'registered',
                        registeredAt: new Date(now.getTime() - (offset + 1) * DAY_MS),
                        attendedAt: isPast && !isCancelled && offset % 3 !== 0
                            ? new Date(startsAt.getTime() + 30 * 60 * 1000)
                            : null
                    });
                    if (!isCancelled) event.registrationCount += 1;
                }
                if (isMockNotified) {
                    for (const student of students) {
                        add('ClubEventEmailDelivery', {
                            eventId: event._id,
                            studentId: student._id,
                            status: 'sent',
                            deliveryMode: 'mock',
                            attempts: 1,
                            lastError: 'Mock delivery; SMTP was not contacted',
                            sentAt: now
                        });
                    }
                }
            }
        }
    }

    for (const student of students) {
        const upcomingEvents = events.filter(({ event }) =>
            event.status === 'published' && event.startsAt > now
        );
        for (const { event } of upcomingEvents.slice(0, 2)) {
            addNotification(student, {
                category: 'system',
                title: `Upcoming club event: ${event.title}`,
                body: `${event.venue} · ${event.startsAt.toLocaleDateString()}`,
                relatedType: 'club-event',
                relatedId: event._id,
                dedupeKey: `demo:${runId}:event:${event._id}:${student._id}`
            });
        }
    }

    return { records, files, students, faculty, coordinator, admin, departments, subjectsByDepartment, runId };
}

function createManifestModel() {
    const schema = new mongoose.Schema({
        runId: { type: String, required: true, unique: true },
        status: { type: String, enum: ['seeding', 'complete'], required: true },
        ids: { type: mongoose.Schema.Types.Mixed, required: true },
        createdAt: { type: Date, default: Date.now }
    }, { collection: 'demo_seed_manifests' });
    return mongoose.models.DemoSeedManifest ||
        mongoose.model('DemoSeedManifest', schema, 'demo_seed_manifests');
}

async function seedDemoData(models, manifestModel, config) {
    if (await manifestModel.exists({})) {
        throw new Error('A demo seed manifest already exists. Run npm run reset:demo before reseeding.');
    }

    const runId = crypto.randomBytes(4).toString('hex');
    const passwordHash = await bcrypt.hash(config.password, 10);
    const data = buildDemoData(runId, passwordHash, models);
    const generatedUsers = data.records.User;
    const emails = generatedUsers.map((user) => user.email);
    const rollNumbers = generatedUsers.map((user) => user.rollNumber);
    if (await models.User.exists({
        $or: [{ email: { $in: emails } }, { rollNumber: { $in: rollNumbers } }]
    })) {
        throw new Error('A generated demo account identifier already exists; no records were inserted.');
    }

    const ids = Object.fromEntries(
        Object.entries(data.records).map(([name, documents]) => [
            name,
            documents.map((document) => document._id)
        ])
    );
    ids.files = data.files.map((file) => file.id);
    const manifest = await manifestModel.create({
        runId,
        status: 'seeding',
        ids
    });

    for (const file of data.files) {
        await storeFile(file.buffer, file.filename, file.contentType, file.metadata, file.id);
    }

    const insertionOrder = [
        'Department', 'User', 'Section', 'FacultyProfile', 'GradingScheme', 'Subject',
        'Timetable', 'Setting', 'Attendance', 'Mark', 'Fee', 'Payment', 'Assignment',
        'Submission', 'Announcement', 'Notification', 'Club', 'ClubMembership',
        'ClubEvent', 'ClubEventRegistration', 'ClubEventEmailDelivery'
    ];
    for (const modelName of insertionOrder) {
        const documents = data.records[modelName] || [];
        if (documents.length) await models[modelName].insertMany(documents, { ordered: true });
    }

    manifest.status = 'complete';
    await manifest.save();
    return { runId, counts: Object.fromEntries(
        Object.entries(data.records).map(([name, documents]) => [name, documents.length])
    ), accountEmails: {
        admin: data.admin.email,
        coordinator: data.coordinator.email,
        faculty: data.faculty[0].email,
        student: data.students[0].email
    } };
}

function idList(ids, name) {
    return Array.isArray(ids[name]) ? ids[name] : [];
}

async function resetDemoManifest(models, manifestModel, manifest) {
    const ids = manifest.ids || {};
    const fileFilter = {
        _id: { $in: idList(ids, 'files') }
    };
    const fileCursor = getGridFsBucket().find(fileFilter);
    for await (const file of fileCursor) {
        await getGridFsBucket().delete(file._id);
    }

    const manifestCollections = [
        'Submission', 'Payment', 'ClubEventRegistration', 'ClubEventEmailDelivery',
        'ClubMembership', 'Notification', 'Attendance', 'Mark', 'Fee',
        'Assignment', 'Announcement', 'ClubEvent', 'Club', 'Timetable',
        'Setting', 'FacultyProfile', 'Subject', 'GradingScheme', 'Section',
        'Department', 'User'
    ];
    for (const modelName of manifestCollections) {
        const manifestIds = idList(ids, modelName);
        await models[modelName].deleteMany({ _id: { $in: manifestIds } });
    }
    await manifestModel.deleteOne({ _id: manifest._id });
}

async function resetDemoData(models, manifestModel) {
    const manifests = await manifestModel.find({}).sort({ createdAt: 1 });
    for (const manifest of manifests) {
        await resetDemoManifest(models, manifestModel, manifest);
    }
    return manifests.length;
}

async function main() {
    const command = process.argv[2];
    if (!['seed', 'reset'].includes(command)) {
        throw new Error('Use `npm run seed:demo` or `npm run reset:demo`');
    }
    const config = getSeedConfiguration();
    const models = require('../server');
    const manifestModel = createManifestModel();
    await mongoose.connect(config.uri);
    if (mongoose.connection.name !== config.databaseName ||
        !mongoose.connection.name.toLowerCase().endsWith('_demo')) {
        throw new Error('Connected database did not match the explicitly guarded demo database');
    }

    try {
        if (command === 'seed') {
            const result = await seedDemoData(models, manifestModel, config);
            console.log(`Seeded demo run ${result.runId} in database ${config.databaseName}.`);
            console.log('Demo account emails (all use the configured DEMO_SEED_PASSWORD):');
            for (const [role, email] of Object.entries(result.accountEmails)) {
                console.log(`  ${role}: ${email}`);
            }
            console.log('Account patterns: faculty01..faculty06 and student01..student25, each with the same run suffix.');
            console.log('No real email was sent; seeded event deliveries are marked as mock.');
            console.log('Counts:', JSON.stringify(result.counts));
        } else {
            const count = await resetDemoData(models, manifestModel);
            console.log(`Reset ${count} manifest-tracked demo seed run(s) in database ${config.databaseName}.`);
            console.log('Only records linked to those runs were removed; the database was not dropped.');
        }
    } finally {
        await mongoose.disconnect();
    }
}

if (require.main === module) {
    main()
        .catch((error) => {
            console.error('Demo data operation failed:', error.message);
            process.exitCode = 1;
        })
        // Requiring server.js opens a session-store connection that would keep Node alive.
        .finally(() => process.exit(process.exitCode || 0));
}

module.exports = {
    buildDemoData,
    createPdf,
    getSeedConfiguration,
    resetDemoData,
    seedDemoData
};
