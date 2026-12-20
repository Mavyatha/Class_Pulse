async function findActiveCohort({
    Department,
    Section,
    departmentName,
    departmentId,
    year,
    semester,
    section
}) {
    const department = await Department.findOne(
        departmentId
            ? { _id: departmentId, active: true }
            : { name: departmentName, active: true }
    );
    if (!department) return null;

    const cohortSection = await Section.findOne({
        departmentId: department._id,
        year,
        semester,
        name: section,
        active: true
    });
    if (!cohortSection) return null;

    return { department, section: cohortSection };
}

module.exports = { findActiveCohort };
