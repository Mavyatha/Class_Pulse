const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

class TimetableValidationError extends Error {}

function isTime(value) {
    return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function timeInMinutes(value) {
    const [hour, minute] = value.split(':').map(Number);
    return hour * 60 + minute;
}

function normalizeTimetableSlots(day, slots) {
    if (!WEEKDAYS.includes(day)) {
        throw new TimetableValidationError('Choose a valid day of the week');
    }
    if (!Array.isArray(slots) || slots.length > 100) {
        throw new TimetableValidationError('Timetable slots must be an array of at most 100 classes');
    }

    const normalizedSlots = slots.map(slot => {
        if (!slot || typeof slot !== 'object' || Array.isArray(slot)) {
            throw new TimetableValidationError('Each timetable slot must be an object');
        }
        const subject = typeof slot.subject === 'string' ? slot.subject.trim() : '';
        if (!subject || subject.length > 120 || !isTime(slot.startTime) || !isTime(slot.endTime)) {
            throw new TimetableValidationError('Each class needs a subject and valid start and end times');
        }
        if (timeInMinutes(slot.endTime) <= timeInMinutes(slot.startTime)) {
            throw new TimetableValidationError('Class end time must be after its start time');
        }

        const cleanSlot = { startTime: slot.startTime, endTime: slot.endTime, subject };
        for (const field of ['faculty', 'building', 'roomNo']) {
            if (slot[field] !== undefined && typeof slot[field] !== 'string') {
                throw new TimetableValidationError(`Class ${field} must be text`);
            }
            cleanSlot[field] = typeof slot[field] === 'string' ? slot[field].trim().slice(0, 100) : '';
        }
        return cleanSlot;
    }).sort((a, b) => a.startTime.localeCompare(b.startTime));

    for (let index = 1; index < normalizedSlots.length; index += 1) {
        if (timeInMinutes(normalizedSlots[index].startTime) <
            timeInMinutes(normalizedSlots[index - 1].endTime)) {
            throw new TimetableValidationError('Classes on the same day cannot overlap');
        }
    }
    return normalizedSlots;
}

module.exports = {
    TimetableValidationError,
    isTime,
    normalizeTimetableSlots,
    timeInMinutes
};
