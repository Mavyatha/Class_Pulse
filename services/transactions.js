/** True when MongoDB rejected a transaction because it is not a replica set / mongos. */
function isTransactionUnsupported(error) {
    return error?.codeName === 'IllegalOperation' ||
        Boolean(error?.message?.includes('Transaction numbers are only allowed'));
}

const TRANSACTIONS_REQUIRED_MESSAGE =
    'This action requires MongoDB transactions; configure MongoDB as a replica set (MongoDB Atlas already is).';

module.exports = { isTransactionUnsupported, TRANSACTIONS_REQUIRED_MESSAGE };
