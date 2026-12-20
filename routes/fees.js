const express = require('express');
const mongoose = require('mongoose');
const { isTransactionUnsupported, TRANSACTIONS_REQUIRED_MESSAGE } = require('../services/transactions');
const {
    Fee,
    Payment
} = require('../models/portal');
const {
    MAX_UPLOAD_BYTES,
    deleteFile,
    findFile,
    getGridFsBucket,
    storeFile,
    validateUpload,
    UploadValidationError
} = require('../services/fileStorage');

function isMoney(value) {
    return Number.isFinite(value) && value > 0 && Math.round(value * 100) === value * 100;
}

function feeTotal(items) {
    return Math.round(items.reduce((total, item) => total + item.amount, 0) * 100) / 100;
}

function presentFee(fee) {
    const paidAmount = fee.paidAmount || 0;
    return {
        ...fee.toObject(),
        paidAmount,
        pendingAmount: Math.max(0, Math.round((fee.totalAmount - paidAmount) * 100) / 100),
        status: paidAmount >= fee.totalAmount
            ? 'Paid'
            : paidAmount > 0
                ? 'Partially Paid'
                : 'Pending'
    };
}

function parseFeeItems(items) {
    if (!Array.isArray(items) || !items.length || items.length > 100) return null;
    const parsed = [];
    for (const item of items) {
        if (!item || typeof item.description !== 'string' ||
            !item.description.trim() || item.description.trim().length > 120 ||
            !Number.isFinite(item.amount) || item.amount < 0 ||
            Math.round(item.amount * 100) !== item.amount * 100) {
            return null;
        }
        parsed.push({ description: item.description.trim(), amount: item.amount });
    }
    return parsed;
}

function createFeesRouter({ User, requireLogin, requireAdmin }) {
    const router = express.Router();
    router.use(requireLogin);

    router.get('/', async (req, res) => {
        try {
            const user = await User.findById(req.session.userId).select('role');
            if (!user) return res.status(401).json({ error: 'Please login first' });
            const role = user.role || 'student';
            if (!['student', 'admin'].includes(role)) {
                return res.status(403).json({ error: 'You do not have permission to view fee records' });
            }
            if (role === 'admin' && req.query.studentId &&
                !mongoose.isValidObjectId(req.query.studentId)) {
                return res.status(400).json({ error: 'Choose a valid student account' });
            }
            const filter = role === 'admin' && req.query.studentId
                ? { studentId: req.query.studentId }
                : role === 'student'
                    ? { studentId: user._id }
                    : {};
            const fees = await Fee.find(filter)
                .populate('studentId', 'name rollNumber department year semester section')
                .sort({ dueAt: 1 })
                .limit(1000);
            return res.json(fees.map(presentFee));
        } catch (error) {
            console.error('Fee list error:', error);
            return res.status(500).json({ error: 'Unable to load fee records right now' });
        }
    });

    router.post('/', requireAdmin, async (req, res) => {
        const body = req.body || {};
        const items = parseFeeItems(body.items);
        const dueAt = typeof body.dueAt === 'string' ? new Date(body.dueAt) : new Date(NaN);
        if (!mongoose.isValidObjectId(body.studentId) ||
            typeof body.semester !== 'string' || !body.semester.trim() ||
            body.semester.trim().length > 20 ||
            typeof body.currency !== 'string' || !/^[A-Z]{3}$/.test(body.currency) ||
            !items || Number.isNaN(dueAt.getTime())) {
            return res.status(400).json({ error: 'Provide a student, semester, ISO currency, due date, and valid fee items' });
        }
        const totalAmount = feeTotal(items);
        if (totalAmount <= 0) {
            return res.status(400).json({ error: 'The total fee must be greater than zero' });
        }

        try {
            const student = await User.findOne({ _id: body.studentId, role: 'student' }).select('_id');
            if (!student) return res.status(400).json({ error: 'Choose an existing student account' });
            const fee = await Fee.create({
                studentId: student._id,
                semester: body.semester.trim(),
                currency: body.currency,
                items,
                totalAmount,
                dueAt,
                createdBy: req.session.userId,
                note: typeof body.note === 'string' ? body.note.trim().slice(0, 500) : ''
            });
            return res.status(201).json(presentFee(fee));
        } catch (error) {
            console.error('Fee creation error:', error);
            return res.status(500).json({ error: 'Unable to create the fee record right now' });
        }
    });

    router.patch('/:feeId', requireAdmin, async (req, res) => {
        if (!mongoose.isValidObjectId(req.params.feeId)) {
            return res.status(400).json({ error: 'Choose a valid fee record' });
        }
        try {
            const fee = await Fee.findById(req.params.feeId);
            if (!fee) return res.status(404).json({ error: 'Fee record not found' });

            const body = req.body || {};
            let items = fee.items;
            if (body.items !== undefined) {
                items = parseFeeItems(body.items);
                if (!items) return res.status(400).json({ error: 'Provide valid fee items' });
            }
            const totalAmount = feeTotal(items);
            if (totalAmount < (fee.paidAmount || 0) || totalAmount <= 0) {
                return res.status(409).json({ error: 'The revised total cannot be below the amount already paid' });
            }
            if (body.dueAt !== undefined) {
                const dueAt = new Date(body.dueAt);
                if (typeof body.dueAt !== 'string' || Number.isNaN(dueAt.getTime())) {
                    return res.status(400).json({ error: 'Choose a valid due date' });
                }
                fee.dueAt = dueAt;
            }
            if (body.note !== undefined) {
                if (typeof body.note !== 'string') return res.status(400).json({ error: 'Note must be text' });
                fee.note = body.note.trim().slice(0, 500);
            }
            fee.items = items;
            fee.totalAmount = totalAmount;
            await fee.save();
            return res.json(presentFee(fee));
        } catch (error) {
            console.error('Fee update error:', error);
            return res.status(500).json({ error: 'Unable to update the fee record right now' });
        }
    });

    router.get('/payments', async (req, res) => {
        try {
            const user = await User.findById(req.session.userId).select('role');
            if (!user) return res.status(401).json({ error: 'Please login first' });
            const role = user.role || 'student';
            if (!['student', 'admin'].includes(role)) {
                return res.status(403).json({ error: 'You do not have permission to view payment records' });
            }
            const filter = role === 'student' ? { studentId: user._id } : {};
            const payments = await Payment.find(filter)
                .populate('feeId', 'semester currency dueAt totalAmount')
                .populate('studentId', 'name rollNumber department')
                .sort({ createdAt: -1 })
                .limit(2000);
            return res.json(payments);
        } catch (error) {
            console.error('Payment list error:', error);
            return res.status(500).json({ error: 'Unable to load payment records right now' });
        }
    });

    router.post('/:feeId/payments', async (req, res) => {
        if (!mongoose.isValidObjectId(req.params.feeId)) {
            return res.status(400).json({ error: 'Choose a valid fee record' });
        }
        const { amount, reference = '' } = req.body || {};
        if (!isMoney(amount) || typeof reference !== 'string' || reference.trim().length > 100) {
            return res.status(400).json({ error: 'Provide a positive amount with at most two decimal places and a valid reference' });
        }
        try {
            const user = await User.findById(req.session.userId).select('role');
            if (!user || (user.role || 'student') !== 'student') {
                return res.status(user ? 403 : 401).json({ error: user ? 'Only students can submit payment records' : 'Please login first' });
            }
            const fee = await Fee.findOne({ _id: req.params.feeId, studentId: user._id });
            if (!fee) return res.status(404).json({ error: 'Fee record not found' });
            const pendingPayments = await Payment.aggregate([
                { $match: { feeId: fee._id, status: 'pending' } },
                { $group: { _id: null, total: { $sum: '$amount' } } }
            ]);
            const pendingAmount = pendingPayments[0]?.total || 0;
            const remaining = fee.totalAmount - (fee.paidAmount || 0) - pendingAmount;
            if (amount > remaining + 0.000001) {
                return res.status(409).json({ error: 'Payment amount exceeds the remaining fee balance' });
            }
            const payment = await Payment.create({
                feeId: fee._id,
                studentId: user._id,
                amount,
                currency: fee.currency,
                reference: reference.trim(),
                recordedBy: user._id
            });
            return res.status(201).json(payment);
        } catch (error) {
            console.error('Payment submission error:', error);
            return res.status(500).json({ error: 'Unable to submit the payment record right now' });
        }
    });

    router.patch('/payments/:paymentId', requireAdmin, async (req, res) => {
        if (!mongoose.isValidObjectId(req.params.paymentId)) {
            return res.status(400).json({ error: 'Choose a valid payment record' });
        }
        const { status, note = '' } = req.body || {};
        if (!['verified', 'rejected'].includes(status) ||
            typeof note !== 'string' || note.trim().length > 500) {
            return res.status(400).json({ error: 'Choose verified or rejected and provide a valid note' });
        }

        let session;
        let updatedPayment;
        try {
            session = await mongoose.startSession();
            await session.withTransaction(async () => {
                const payment = await Payment.findOne({
                    _id: req.params.paymentId,
                    status: 'pending'
                }).session(session);
                if (!payment) {
                    const error = new Error('Payment is no longer pending');
                    error.code = 'PAYMENT_CONFLICT';
                    throw error;
                }
                const fee = await Fee.findById(payment.feeId).session(session);
                if (!fee) {
                    const error = new Error('Fee record not found');
                    error.code = 'FEE_NOT_FOUND';
                    throw error;
                }
                if (status === 'verified') {
                    const aggregate = await Payment.aggregate([
                        { $match: { feeId: fee._id, status: 'verified' } },
                        { $group: { _id: null, total: { $sum: '$amount' } } }
                    ]).session(session);
                    const paidAmount = aggregate[0]?.total || 0;
                    if (paidAmount + payment.amount > fee.totalAmount + 0.000001) {
                        const error = new Error('Payment would exceed the fee total');
                        error.code = 'PAYMENT_EXCEEDS_BALANCE';
                        throw error;
                    }
                    fee.paidAmount = Math.round((paidAmount + payment.amount) * 100) / 100;
                    await fee.save({ session });
                    payment.status = 'verified';
                    payment.verifiedBy = req.session.userId;
                    payment.verifiedAt = new Date();
                } else {
                    payment.status = 'rejected';
                }
                payment.note = note.trim();
                await payment.save({ session });
                updatedPayment = payment;
            });
            return res.json(updatedPayment);
        } catch (error) {
            if (['PAYMENT_CONFLICT', 'PAYMENT_EXCEEDS_BALANCE'].includes(error.code)) {
                return res.status(409).json({ error: error.message });
            }
            if (error.code === 'FEE_NOT_FOUND') {
                return res.status(404).json({ error: 'Fee record not found' });
            }
            if (isTransactionUnsupported(error)) {
                return res.status(503).json({ error: TRANSACTIONS_REQUIRED_MESSAGE });
            }
            console.error('Payment verification error:', error);
            return res.status(500).json({ error: 'Unable to update the payment status right now' });
        } finally {
            if (session) {
                try {
                    await session.endSession();
                } catch (error) {
                    console.error('Payment verification session cleanup error:', error);
                }
            }
        }
    });

    router.put(
        '/payments/:paymentId/receipt',
        express.raw({ type: 'application/octet-stream', limit: MAX_UPLOAD_BYTES }),
        async (req, res) => {
            if (!mongoose.isValidObjectId(req.params.paymentId)) {
                return res.status(400).json({ error: 'Choose a valid payment record' });
            }
            let uploadedFileId;
            let fileAttached = false;
            try {
                const payment = await Payment.findById(req.params.paymentId);
                if (!payment) return res.status(404).json({ error: 'Payment record not found' });
                const user = await User.findById(req.session.userId).select('role');
                if (!user) return res.status(401).json({ error: 'Please login first' });
                if ((user.role || 'student') !== 'admin' &&
                    String(payment.studentId) !== String(user._id)) {
                    return res.status(403).json({ error: 'You can only upload a receipt to your own payment record' });
                }
                if (payment.status !== 'pending') {
                    return res.status(409).json({ error: 'A receipt can only be changed while payment is pending' });
                }
                const upload = validateUpload(req.body, req.get('x-file-name'), 'fee-receipt');
                uploadedFileId = await storeFile(req.body, upload.filename, upload.contentType, {
                    ownerId: String(payment.studentId),
                    purpose: 'fee-receipt',
                    paymentId: String(payment._id)
                });
                const previousFileId = payment.receiptFileId;
                payment.receiptFileId = uploadedFileId;
                await payment.save();
                fileAttached = true;
                if (previousFileId) {
                    try {
                        await deleteFile(previousFileId);
                    } catch (cleanupError) {
                        console.error('Previous receipt cleanup error:', cleanupError);
                    }
                }
                return res.json({ success: true, fileId: String(uploadedFileId) });
            } catch (error) {
                if (uploadedFileId && !fileAttached) {
                    try {
                        await deleteFile(uploadedFileId);
                    } catch (cleanupError) {
                        console.error('Failed receipt cleanup error:', cleanupError);
                    }
                }
                if (error instanceof UploadValidationError) {
                    return res.status(400).json({ error: error.message });
                }
                console.error('Receipt upload error:', error);
                return res.status(500).json({ error: 'Unable to save the receipt right now' });
            }
        }
    );

    router.get('/payments/:paymentId/receipt', async (req, res) => {
        if (!mongoose.isValidObjectId(req.params.paymentId)) {
            return res.status(400).json({ error: 'Choose a valid payment record' });
        }
        try {
            const payment = await Payment.findById(req.params.paymentId);
            if (!payment || !payment.receiptFileId) {
                return res.status(404).json({ error: 'Receipt not found' });
            }
            const user = await User.findById(req.session.userId).select('role');
            if (!user) return res.status(401).json({ error: 'Please login first' });
            if ((user.role || 'student') !== 'admin' &&
                String(payment.studentId) !== String(user._id)) {
                return res.status(403).json({ error: 'You can only view your own payment receipt' });
            }
            const file = await findFile(payment.receiptFileId);
            if (!file) return res.status(404).json({ error: 'Receipt file not found' });
            res.set({
                'Content-Type': file.contentType || 'application/octet-stream',
                'Content-Disposition': `attachment; filename="${file.filename}"`,
                'X-Content-Type-Options': 'nosniff'
            });
            const stream = getGridFsBucket().openDownloadStream(file._id);
            stream.on('error', error => {
                console.error('Receipt download stream error:', error);
                if (!res.headersSent) res.status(500).json({ error: 'Unable to download the receipt right now' });
                else res.destroy(error);
            });
            return stream.pipe(res);
        } catch (error) {
            console.error('Receipt download error:', error);
            return res.status(500).json({ error: 'Unable to download the receipt right now' });
        }
    });

    router.use((error, req, res, next) => {
        if (error.type === 'entity.too.large') {
            return res.status(413).json({ error: 'File exceeds the upload size limit' });
        }
        return next(error);
    });

    return router;
}

module.exports = { createFeesRouter, feeTotal, isMoney, parseFeeItems, presentFee };
