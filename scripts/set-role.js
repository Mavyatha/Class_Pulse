require('dotenv').config();

const mongoose = require('mongoose');
const { User } = require('../server');
const { FacultyProfile } = require('../models/portal');

async function setRole(email, role) {
    if (!email || !['student', 'faculty', 'admin', 'clubCoordinator'].includes(role)) {
        throw new Error('Usage: node scripts/set-role.js <existing-user-email> <student|faculty|admin|clubCoordinator>');
    }
    if (!process.env.MONGODB_URI) {
        throw new Error('MONGODB_URI must be configured');
    }

    await mongoose.connect(process.env.MONGODB_URI);
    const user = await User.findOne({ email: email.trim() });
    if (!user) {
        throw new Error('No account matches that email');
    }
    if ((user.role || 'student') === 'admin' && role !== 'admin' &&
        await User.countDocuments({ role: 'admin' }) <= 1) {
        throw new Error('The last administrator cannot be demoted');
    }

    user.role = role;
    await user.save();
    if (role === 'faculty') {
        await FacultyProfile.findOneAndUpdate(
            { userId: user._id },
            { $setOnInsert: { department: user.department } },
            { upsert: true, new: true, runValidators: true }
        );
    } else {
        await FacultyProfile.deleteOne({ userId: user._id });
    }
    console.log(`Updated role for account ${user._id}: ${role}`);
}

setRole(process.argv[2], process.argv[3])
    .catch(error => {
        console.error(error.message);
        process.exitCode = 1;
    })
    .finally(async () => {
        if (mongoose.connection.readyState) {
            await mongoose.disconnect();
        }
    });
