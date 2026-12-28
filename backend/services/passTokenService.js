/**
 * QR Pass Token Service
 *
 * Generates and verifies the cryptographically-signed identifier embedded
 * inside every event-entry QR code.
 *
 * Design:
 *  - The QR content is an opaque signed token derived with HMAC-SHA256 using
 *    a server-only secret. It cannot be forged, guessed, or reused for a
 *    different registration without the secret.
 *  - Only the SHA-256 hash of the token is persisted in the database, so a
 *    database leak never exposes a usable pass credential.
 *  - The token is deterministic per registration, so a student's confirmed
 *    registration always reproduces the exact same QR pass (required for
 *    "show my pass again").
 *  - No student PII, passwords, JWTs, or database internals are encoded.
 */
const crypto = require("crypto");
const { JWT_SECRET } = require("../middleware/auth");

const PASS_PREFIX = "PBRVITS-PASS";
const PASS_VERSION = "v1";
const QR_PASS_SECRET = process.env.QR_PASS_SECRET || JWT_SECRET;

let cachedSecretHash = null;

function passSecret() {
    if (!cachedSecretHash) {
        cachedSecretHash = crypto
            .createHash("sha256")
            .update(`pbr-vits-qr-pass:${QR_PASS_SECRET}`)
            .digest();
    }
    return cachedSecretHash;
}

/** Raw signed token for a registration (what the QR code encodes). */
function generatePassToken(registrationId) {
    const message = `${PASS_PREFIX}:${PASS_VERSION}:${registrationId}`;
    const signature = crypto
        .createHmac("sha256", passSecret())
        .update(message)
        .digest("base64url");
    return `${PASS_PREFIX}.${registrationId}.${signature}`;
}

/** SHA-256 hex digest of a token (the value persisted in the database). */
function hashToken(token) {
    return crypto.createHash("sha256").update(token).digest("hex");
}

/**
 * Validates a scanned token.
 * Returns the encoded registration_id on success, or null when invalid.
 */
function verifyPassToken(token) {
    if (typeof token !== "string") return null;
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    if (parts[0] !== PASS_PREFIX) return null;

    const registrationId = parseInt(parts[1], 10);
    if (!Number.isInteger(registrationId) || registrationId <= 0) return null;

    const expectedSignature = generatePassToken(registrationId).split(".")[2];

    const a = Buffer.from(parts[2] || "");
    const b = Buffer.from(expectedSignature);
    if (a.length !== b.length) return null;

    return crypto.timingSafeEqual(a, b) ? registrationId : null;
}

module.exports = {
    PASS_PREFIX,
    generatePassToken,
    hashToken,
    verifyPassToken
};