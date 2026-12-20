async function sendMockClubEventAnnouncement({ to }) {
    if (typeof to !== 'string' || !to.toLowerCase().endsWith('.invalid')) {
        throw new Error('The demo email mock only accepts reserved .invalid addresses');
    }
    return 'mock-delivery';
}

module.exports = { sendMockClubEventAnnouncement };
