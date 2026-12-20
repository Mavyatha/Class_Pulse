const mongoose = require('mongoose');

const configuredLimit = process.env.MAX_UPLOAD_BYTES === undefined
    ? 10 * 1024 * 1024
    : Number(process.env.MAX_UPLOAD_BYTES);
if (!Number.isSafeInteger(configuredLimit) || configuredLimit < 1024 || configuredLimit > 50 * 1024 * 1024) {
    throw new Error('MAX_UPLOAD_BYTES must be an integer between 1024 and 52428800');
}
const MAX_UPLOAD_BYTES = configuredLimit;

class UploadValidationError extends Error {}

const FILE_TYPES = {
    '.pdf': { mime: 'application/pdf', purposes: ['assignment', 'submission', 'fee-receipt'] },
    '.doc': { mime: 'application/msword', purposes: ['assignment', 'submission'] },
    '.docx': { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', purposes: ['assignment', 'submission'] },
    '.rtf': { mime: 'application/rtf', purposes: ['assignment', 'submission'] },
    '.txt': { mime: 'text/plain', purposes: ['assignment', 'submission'] },
    '.png': { mime: 'image/png', purposes: ['fee-receipt'] },
    '.jpg': { mime: 'image/jpeg', purposes: ['fee-receipt'] },
    '.jpeg': { mime: 'image/jpeg', purposes: ['fee-receipt'] }
};

function getGridFsBucket() {
    if (!mongoose.connection.db) {
        throw new Error('MongoDB must be connected before accessing uploaded files');
    }
    return new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: 'classpulse_files' });
}

function cleanFileName(value) {
    let name = String(value || '').split(/[\\/]/).pop() || '';
    try {
        name = decodeURIComponent(name);
    } catch {
        throw new UploadValidationError('File name is malformed');
    }
    name = name.normalize('NFKC').replace(/[^\w.-]/g, '_').slice(0, 120);
    if (!name || name === '.' || name === '..') {
        throw new UploadValidationError('A valid file name is required');
    }
    return name;
}

function fileMatchesSignature(extension, buffer) {
    if (extension === '.pdf') return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
    if (extension === '.doc') return buffer.subarray(0, 8).equals(Buffer.from('D0CF11E0A1B11AE1', 'hex'));
    if (extension === '.docx') {
        return buffer.length >= 4 &&
            buffer[0] === 0x50 &&
            buffer[1] === 0x4b &&
            buffer.includes(Buffer.from('word/document.xml'));
    }
    if (extension === '.png') {
        return buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    }
    if (extension === '.jpg' || extension === '.jpeg') {
        return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    }
    if (extension === '.rtf') return buffer.subarray(0, 5).toString('ascii') === '{\\rtf';
    if (extension === '.txt') return !buffer.includes(0);
    return false;
}

function validateUpload(buffer, originalName, purpose) {
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
        throw new UploadValidationError('Choose a non-empty file');
    }
    if (buffer.length > MAX_UPLOAD_BYTES) {
        throw new UploadValidationError(`File exceeds the ${Math.floor(MAX_UPLOAD_BYTES / (1024 * 1024))} MB upload limit`);
    }
    const filename = cleanFileName(originalName);
    const extension = filename.slice(filename.lastIndexOf('.')).toLowerCase();
    const type = FILE_TYPES[extension];
    if (!type || !type.purposes.includes(purpose)) {
        throw new UploadValidationError('This file type is not permitted for this upload');
    }
    if (!fileMatchesSignature(extension, buffer)) {
        throw new UploadValidationError('The file contents do not match the permitted file type');
    }
    return { filename, contentType: type.mime };
}

function storeFile(buffer, filename, contentType, metadata, fileId) {
    return new Promise((resolve, reject) => {
        const bucket = getGridFsBucket();
        const options = {
            contentType,
            metadata
        };
        const upload = fileId
            ? bucket.openUploadStreamWithId(new mongoose.Types.ObjectId(fileId), filename, options)
            : bucket.openUploadStream(filename, options);
        upload.once('error', reject);
        upload.once('finish', () => resolve(upload.id));
        upload.end(buffer);
    });
}

function findFile(fileId) {
    if (!mongoose.isValidObjectId(fileId)) return Promise.resolve(null);
    return getGridFsBucket().find({ _id: new mongoose.Types.ObjectId(fileId) }).next();
}

function deleteFile(fileId) {
    if (!mongoose.isValidObjectId(fileId)) return Promise.resolve();
    return getGridFsBucket().delete(new mongoose.Types.ObjectId(fileId));
}

module.exports = {
    MAX_UPLOAD_BYTES,
    cleanFileName,
    deleteFile,
    findFile,
    getGridFsBucket,
    storeFile,
    validateUpload,
    UploadValidationError
};
