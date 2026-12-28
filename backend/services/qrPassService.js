/**
 * qrPassService
 *
 * Persistence + QR-rendering helpers for event entry passes.
 * The raw pass token is never stored; only its SHA-256 hash is kept,
 * so a database leak cannot expose usable credentials.
 */
const { pool } = require("../db");
const QRCode = require("qrcode");
const { generatePassToken, hashToken } = require("./passTokenService");

/**
 * Issues (or refreshes) the QR pass for a registration.
 * Returns the raw signed token — the only place it reaches the caller.
 */
async function issueRegistrationPass({ registrationId, eventId, userId }) {
    const token = generatePassToken(registrationId);
    const tokenHash = hashToken(token);

    await pool.query(
        `INSERT INTO registration_qr_passes (registration_id, event_id, user_id, pass_token_hash, revoked_at)
         VALUES (?, ?, ?, ?, NULL)
         ON DUPLICATE KEY UPDATE pass_token_hash = VALUES(pass_token_hash), revoked_at = NULL`,
        [registrationId, eventId, userId, tokenHash, tokenHash]
    );

    return token;
}

/** Marks a registration's pass as revoked (e.g. after cancellation). */
async function revokeRegistrationPass(registrationId) {
    await pool.query(
        "UPDATE registration_qr_passes SET revoked_at = CURRENT_TIMESTAMP WHERE registration_id = ?",
        [registrationId]
    );
    return true;
}

/** Renders a signed token as a PNG data-URL for display/download. */
async function toQrDataUrl(token) {
    return QRCode.toDataURL(token, {
        errorCorrectionLevel: "M",
        margin: 1,
        width: 360,
        color: { dark: "#000000", light: "#ffffff" }
    });
}

module.exports = {
    issueRegistrationPass,
    revokeRegistrationPass,
    toQrDataUrl
};