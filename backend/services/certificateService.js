/**
 * PBR VITS Digital Certificate PDF Generator
 * Renders a professional A4 landscape participation certificate from a
 * validated database record. Returns a Buffer so the caller controls headers.
 *
 * Uses the project branding palette: Navy #0B2545, Royal #134074, Gold #EEB902.
 */
const PDFDocument = require("pdfkit");

const NAVY = "#0B2545";
const NAVY_DARK = "#07172B";
const ROYAL = "#134074";
const GOLD = "#EEB902";
const GOLD_DARK = "#C9A000";
const LIGHT = "#FBFBF7";
const MUTED = "#64748B";
const RED = "#C0392B";

// A4 landscape is 841.89 x 595.28 points
const PAGE_WIDTH = 841.89;
const PAGE_HEIGHT = 595.28;

const COLLEGE_NAME = "PBR VITS COLLEGE";
const COLLEGE_FULL_NAME =
    "PBR Visvodaya Institute of Technology & Science";
const COLLEGE_LOCATION =
    "Udayagiri Road, Kavali, SPSR Nellore, Andhra Pradesh - 524201";

/**
 * Format an ISO/date value into e.g. "15 September 2026".
 */
function formatLongDate(value) {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return date.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "long",
        year: "numeric"
    });
}

/**
 * Truncate a string so it fits within a maximum width for a given font size.
 */
function fitText(doc, text, font, size, maxWidth) {
    const value = String(text || "");
    doc.font(font).fontSize(size);
    if (doc.widthOfString(value) <= maxWidth) return value;
    let truncated = value;
    while (truncated.length > 4 && doc.widthOfString(truncated + "...") > maxWidth) {
        truncated = truncated.slice(0, -1);
    }
    return truncated + "...";
}

/**
 * Draw a decorative double border with corner ornaments.
 */
function drawBorder(doc) {
    const margin = 18;
    // Outer thick navy band
    doc.save();
    doc.lineWidth(6).strokeColor(NAVY);
    doc.rect(margin, margin, PAGE_WIDTH - margin * 2, PAGE_HEIGHT - margin * 2).stroke();

    // Gold inner line
    doc.lineWidth(2.5).strokeColor(GOLD);
    doc.rect(margin + 9, margin + 9, PAGE_WIDTH - (margin + 9) * 2, PAGE_HEIGHT - (margin + 9) * 2).stroke();

    // Thin navy accent line
    doc.lineWidth(0.8).strokeColor(ROYAL);
    doc.rect(margin + 15, margin + 15, PAGE_WIDTH - (margin + 15) * 2, PAGE_HEIGHT - (margin + 15) * 2).stroke();
    doc.restore();
}

/**
 * Draw the PBR VITS seal placeholder (no official logo asset exists in the
 * project, so a clean drawn emblem is used instead of inventing a signature).
 */
function drawSeal(doc, cx, cy) {
    doc.save();
    doc.circle(cx, cy, 34).lineWidth(3).strokeColor(GOLD).stroke();
    doc.circle(cx, cy, 28).lineWidth(1).strokeColor(NAVY).stroke();
    doc.circle(cx, cy, 24).fillColor(NAVY).fill();

    doc.fillColor("#FFFFFF").font("Helvetica-Bold").fontSize(11);
    doc.text("PBR", cx - 24, cy - 12, { width: 48, align: "center" });
    doc.fillColor(GOLD).font("Helvetica-Bold").fontSize(11);
    doc.text("VITS", cx - 24, cy + 0, { width: 48, align: "center" });
    doc.restore();
}

/**
 * Draw a signature line with the authorized designation.
 */
function drawSignature(doc, x, y, width) {
    doc.save();
    doc.lineWidth(1).strokeColor(NAVY);
    doc.moveTo(x, y).lineTo(x + width, y).stroke();
    doc.fillColor(NAVY).font("Helvetica-Bold").fontSize(10);
    doc.text("Authorized Signatory", x, y + 6, { width, align: "center" });
    doc.fillColor(MUTED).font("Helvetica").fontSize(8);
    doc.text("Event Coordinator / Principal", x, y + 20, { width, align: "center" });
    doc.fillColor(NAVY).font("Helvetica-Bold").fontSize(8.5);
    doc.text(COLLEGE_NAME, x, y + 32, { width, align: "center" });
    doc.restore();
}

/**
 * Generate the certificate PDF.
 * @param {Object} data
 * @param {string} data.studentName
 * @param {string} data.eventName
 * @param {string} [data.eventDate]
 * @param {string} [data.eventVenue]
 * @param {string} [data.eventOrganizer]
 * @param {string} data.certificateNumber
 * @param {string} [data.issuedAt]
 * @param {string} [data.department]
 * @param {string} [data.status] - 'issued' | 'revoked'
 * @param {string} [data.revocationReason]
 * @returns {Promise<Buffer>}
 */
function generateCertificatePdf(data) {
    return new Promise((resolve, reject) => {
        try {
            const doc = new PDFDocument({
                size: "A4",
                layout: "landscape",
                margins: { top: 40, bottom: 40, left: 50, right: 50 },
                info: {
                    Title: `Certificate of Participation - ${data.studentName}`,
                    Author: COLLEGE_NAME,
                    Subject: data.eventName,
                    Creator: "PBR VITS Event Management System"
                }
            });

            const chunks = [];
            doc.on("data", (chunk) => chunks.push(chunk));
            doc.on("end", () => resolve(Buffer.concat(chunks)));
            doc.on("error", reject);

            // Light background
            doc.rect(0, 0, PAGE_WIDTH, PAGE_HEIGHT).fill(LIGHT);

            drawBorder(doc);

            // ---- Header ----
            drawSeal(doc, 110, 96);

            doc.fillColor(NAVY).font("Helvetica-Bold").fontSize(22);
            doc.text(COLLEGE_NAME, 155, 60, { width: PAGE_WIDTH - 205, align: "center" });

            doc.fillColor(ROYAL).font("Helvetica").fontSize(10.5);
            doc.text(COLLEGE_FULL_NAME, 155, 88, { width: PAGE_WIDTH - 205, align: "center" });

            doc.fillColor(MUTED).font("Helvetica-Oblique").fontSize(8.5);
            doc.text(COLLEGE_LOCATION, 155, 103, { width: PAGE_WIDTH - 205, align: "center" });

            doc.moveTo(200, 122).lineTo(PAGE_WIDTH - 120, 122).lineWidth(1).strokeColor(GOLD).stroke();

            // ---- Title ----
            doc.fillColor(NAVY).font("Helvetica-Bold").fontSize(30);
            doc.text("CERTIFICATE OF PARTICIPATION", 0, 140, {
                width: PAGE_WIDTH,
                align: "center",
                characterSpacing: 2
            });

            doc.moveTo(PAGE_WIDTH / 2 - 120, 182).lineTo(PAGE_WIDTH / 2 + 120, 182).lineWidth(2.5).strokeColor(GOLD).stroke();

            doc.fillColor(MUTED).font("Helvetica").fontSize(12);
            doc.text("This is to certify that", 0, 200, { width: PAGE_WIDTH, align: "center" });

            // ---- Student name ----
            const nameFont = "Helvetica-Bold";
            const nameSize = 32;
            const nameText = fitText(doc, data.studentName, nameFont, nameSize, 640);
            const nameWidth = doc.font(nameFont).fontSize(nameSize).widthOfString(nameText);
            const nameX = (PAGE_WIDTH - nameWidth) / 2;

            doc.fillColor(NAVY).font(nameFont).fontSize(nameSize);
            doc.text(nameText, 0, 226, { width: PAGE_WIDTH, align: "center" });

            // underline under the name
            doc.moveTo((PAGE_WIDTH - Math.min(nameWidth + 40, 700)) / 2, 266)
                .lineTo((PAGE_WIDTH + Math.min(nameWidth + 40, 700)) / 2, 266)
                .lineWidth(1).strokeColor(GOLD).stroke();

            if (data.department) {
                doc.fillColor(MUTED).font("Helvetica-Oblique").fontSize(10);
                doc.text(String(data.department), 0, 272, { width: PAGE_WIDTH, align: "center" });
            }

            // ---- Statement ----
            doc.fillColor(NAVY).font("Helvetica").fontSize(12.5);
            doc.text("has successfully participated in the event", 0, 294, {
                width: PAGE_WIDTH,
                align: "center"
            });

            const eventText = fitText(doc, data.eventName, "Helvetica-Bold", 19, 660);
            doc.fillColor(ROYAL).font("Helvetica-Bold").fontSize(19);
            doc.text(eventText, 0, 316, { width: PAGE_WIDTH, align: "center" });

            // Event meta line
            const metaParts = [];
            if (data.eventDate) metaParts.push(`Date: ${formatLongDate(data.eventDate)}`);
            if (data.eventVenue) metaParts.push(`Venue: ${data.eventVenue}`);
            if (metaParts.length) {
                const metaText = fitText(doc, metaParts.join("   |   "), "Helvetica", 10, 700);
                doc.fillColor(MUTED).font("Helvetica").fontSize(10);
                doc.text(metaText, 0, 346, { width: PAGE_WIDTH, align: "center" });
            }

            if (data.eventOrganizer) {
                const orgText = fitText(doc, `Organized by: ${data.eventOrganizer}`, "Helvetica-Oblique", 9.5, 700);
                doc.fillColor(MUTED).font("Helvetica-Oblique").fontSize(9.5);
                doc.text(orgText, 0, 362, { width: PAGE_WIDTH, align: "center" });
            }

            doc.fillColor(NAVY).font("Helvetica").fontSize(10.5);
            doc.text(
                "This certificate is issued on the basis of verified event registration records.",
                0, 386, { width: PAGE_WIDTH, align: "center" }
            );

            // ---- Footer: certificate id (left), issue date (center), signature (right) ----
            const footerY = 470;

            doc.fillColor(MUTED).font("Helvetica").fontSize(8.5);
            doc.text("Certificate ID", 70, footerY, { width: 220 });
            doc.fillColor(NAVY).font("Helvetica-Bold").fontSize(9.5);
            doc.text(data.certificateNumber, 70, footerY + 12, { width: 240 });

            doc.fillColor(MUTED).font("Helvetica").fontSize(8.5);
            doc.text("Date of Issue", 320, footerY, { width: 200, align: "center" });
            doc.fillColor(NAVY).font("Helvetica-Bold").fontSize(9.5);
            doc.text(formatLongDate(data.issuedAt), 300, footerY + 12, { width: 240, align: "center" });

            drawSignature(doc, 560, footerY + 4, 210);

            // ---- Preview watermark (pre-issuance) ----
            if (data.preview && String(data.status).toLowerCase() !== "revoked") {
                doc.save();
                doc.rotate(-28, { origin: [PAGE_WIDTH / 2, PAGE_HEIGHT / 2] });
                doc.fillColor(ROYAL).fillOpacity(0.10);
                doc.font("Helvetica-Bold").fontSize(100);
                doc.text("PREVIEW", 0, PAGE_HEIGHT / 2 - 55, {
                    width: PAGE_WIDTH,
                    align: "center",
                    characterSpacing: 8
                });
                doc.fillOpacity(1);
                doc.restore();
            }

            // ---- Revoked watermark ----
            if (String(data.status).toLowerCase() === "revoked") {
                doc.save();
                doc.rotate(-28, { origin: [PAGE_WIDTH / 2, PAGE_HEIGHT / 2] });
                doc.fillColor(RED).fillOpacity(0.18);
                doc.font("Helvetica-Bold").fontSize(110);
                doc.text("REVOKED", 0, PAGE_HEIGHT / 2 - 60, {
                    width: PAGE_WIDTH,
                    align: "center",
                    characterSpacing: 10
                });
                doc.fillOpacity(1);
                doc.restore();

                if (data.revocationReason) {
                    doc.fillColor(RED).font("Helvetica-Oblique").fontSize(8);
                    doc.text(`Revocation reason: ${data.revocationReason}`, 0, PAGE_HEIGHT - 46, {
                        width: PAGE_WIDTH,
                        align: "center"
                    });
                }
            }

            doc.end();
        } catch (err) {
            reject(err);
        }
    });
}

module.exports = {
    generateCertificatePdf,
    formatLongDate
};
