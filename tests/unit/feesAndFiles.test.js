const { feeTotal, isMoney, parseFeeItems } = require('../../routes/fees');
const { validateUpload } = require('../../services/fileStorage');

describe('fee record validation', () => {
    test('sums itemized fees and accepts only amounts with at most two decimals', () => {
        expect(feeTotal([{ amount: 125.5 }, { amount: 75 }])).toBe(200.5);
        expect(isMoney(25.25)).toBe(true);
        expect(isMoney(25.255)).toBe(false);
        expect(parseFeeItems([{ description: 'Tuition', amount: 100 }])).toEqual([
            { description: 'Tuition', amount: 100 }
        ]);
        expect(parseFeeItems([{ description: '', amount: 100 }])).toBeNull();
    });
});

describe('uploaded file validation', () => {
    test('accepts a PDF signature and rejects a mismatched extension', () => {
        const pdf = Buffer.from('%PDF-1.7\nclassPulse receipt');
        expect(validateUpload(pdf, 'receipt.pdf', 'fee-receipt')).toMatchObject({
            filename: 'receipt.pdf',
            contentType: 'application/pdf'
        });
        expect(() => validateUpload(pdf, 'receipt.png', 'fee-receipt')).toThrow(
            'file contents do not match'
        );
    });

    test('rejects document types that are not permitted for fee receipts', () => {
        const word = Buffer.from('D0CF11E0A1B11AE1', 'hex');
        expect(() => validateUpload(word, 'document.doc', 'fee-receipt')).toThrow(
            'file type is not permitted'
        );
    });
});
