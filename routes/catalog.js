const express = require('express');
const { Department, Section } = require('../models/portal');

function createCatalogRouter() {
    const router = express.Router();

    router.get('/departments', async (req, res) => {
        try {
            const departments = await Department.find({ active: true })
                .select('name code')
                .sort({ name: 1 })
                .limit(500)
                .lean();
            return res.json(departments);
        } catch (error) {
            console.error('Public department list error:', error);
            return res.status(500).json({ error: 'Unable to load departments right now' });
        }
    });

    router.get('/sections', async (req, res) => {
        const { department, year, semester } = req.query;
        if (typeof department !== 'string' || !department.trim() ||
            department.trim().length > 100 ||
            typeof year !== 'string' || !year.trim() ||
            year.trim().length > 20 ||
            typeof semester !== 'string' || !semester.trim() ||
            semester.trim().length > 20) {
            return res.status(400).json({ error: 'Choose a department, year, and semester' });
        }
        try {
            const departmentRecord = await Department.findOne({
                name: department.trim(),
                active: true
            }).select('_id');
            if (!departmentRecord) return res.json([]);
            const sections = await Section.find({
                departmentId: departmentRecord._id,
                year: year.trim(),
                semester: semester.trim(),
                active: true
            })
                .select('name')
                .sort({ name: 1 })
                .limit(100);
            return res.json(sections);
        } catch (error) {
            console.error('Public section list error:', error);
            return res.status(500).json({ error: 'Unable to load sections right now' });
        }
    });

    return router;
}

module.exports = { createCatalogRouter };
