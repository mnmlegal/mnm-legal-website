/* =========================================================
   MNM LEGAL ASSOCIATES — SHOP BACKEND
   Firebase Cloud Functions (2nd gen) + Razorpay

   Flow:
   1. createBookOrder    — buyer details in, Razorpay order out
   2. (browser)          — Razorpay Checkout collects payment
   3. verifyBookPayment  — checks Razorpay signature + payment
                           status, returns a private download link
   4. downloadBook       — streams the PDF for a valid link
   5. recoverBookDownload— new link if the buyer closed the tab
                           (needs payment ID + same email)

   Secrets (set once, never commit them):
     firebase functions:secrets:set RAZORPAY_KEY_ID
     firebase functions:secrets:set RAZORPAY_KEY_SECRET
   ========================================================= */

const crypto = require("crypto");

const { onCall, onRequest, HttpsError } =
    require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const logger = require("firebase-functions/logger");

const { initializeApp } = require("firebase-admin/app");
const { getFirestore, FieldValue, Timestamp } =
    require("firebase-admin/firestore");
const { getStorage } = require("firebase-admin/storage");

const Razorpay = require("razorpay");

const { BOOKS } = require("./books");

initializeApp();

const db = getFirestore();

const RAZORPAY_KEY_ID = defineSecret("RAZORPAY_KEY_ID");
const RAZORPAY_KEY_SECRET = defineSecret("RAZORPAY_KEY_SECRET");

const REGION = "asia-south1";

const ORDERS = "bookOrders";
const DOWNLOADS = "bookDownloads";

const LINK_VALID_DAYS = 7;
const DOWNLOADS_PER_LINK = 5;

const callableOptions = {
    region: REGION,
    secrets: [RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET],
    maxInstances: 10
};


/* ---------- helpers ---------- */

function razorpayClient() {
    return new Razorpay({
        key_id: RAZORPAY_KEY_ID.value(),
        key_secret: RAZORPAY_KEY_SECRET.value()
    });
}

function cleanText(value, maxLength) {
    return String(value || "").trim().slice(0, maxLength);
}

function isEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);
}

function isIndianPhone(value) {
    return /^(\+?91)?[6-9]\d{9}$/.test(value.replace(/[\s-]/g, ""));
}

function signaturesMatch(expected, received) {
    const a = Buffer.from(expected, "utf8");
    const b = Buffer.from(String(received || ""), "utf8");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function downloadUrlFor(token) {
    const project = process.env.GCLOUD_PROJECT;
    return `https://${REGION}-${project}.cloudfunctions.net/downloadBook?t=${token}`;
}

async function issueDownloadLink(orderId, bookId) {
    const token = crypto.randomBytes(32).toString("hex");
    const expiresAt = Timestamp.fromMillis(
        Date.now() + LINK_VALID_DAYS * 24 * 60 * 60 * 1000
    );

    await db.collection(DOWNLOADS).doc(token).set({
        orderId,
        bookId,
        expiresAt,
        remaining: DOWNLOADS_PER_LINK,
        createdAt: FieldValue.serverTimestamp()
    });

    return {
        downloadUrl: downloadUrlFor(token),
        validDays: LINK_VALID_DAYS,
        downloads: DOWNLOADS_PER_LINK
    };
}

/* Confirms with Razorpay itself that the money was received
   for exactly this order and amount. Captures it if the
   account is set to manual capture. */
async function confirmPayment(razorpay, paymentId, order) {
    let payment = await razorpay.payments.fetch(paymentId);

    if (payment.order_id !== order.razorpayOrderId) {
        throw new HttpsError("permission-denied",
            "This payment does not belong to this order.");
    }

    if (Number(payment.amount) !== order.amountPaise ||
        payment.currency !== "INR") {
        throw new HttpsError("permission-denied",
            "Payment amount does not match.");
    }

    if (payment.status === "authorized") {
        payment = await razorpay.payments.capture(
            paymentId, order.amountPaise, "INR");
    }

    if (payment.status !== "captured") {
        throw new HttpsError("failed-precondition",
            "Payment is not complete yet. If money was deducted, " +
            "please wait a few minutes and use 'Already paid?'.");
    }

    return payment;
}


/* =========================================================
   1. CREATE ORDER
   ========================================================= */

exports.createBookOrder = onCall(callableOptions, async (request) => {

    const data = request.data || {};

    const book = BOOKS[data.bookId];
    if (!book) {
        throw new HttpsError("not-found", "Book not found.");
    }

    const name = cleanText(data.name, 80);
    const email = cleanText(data.email, 120).toLowerCase();
    const phone = cleanText(data.phone, 20);

    if (name.length < 2) {
        throw new HttpsError("invalid-argument", "Please enter your name.");
    }
    if (!isEmail(email)) {
        throw new HttpsError("invalid-argument", "Please enter a valid email.");
    }
    if (!isIndianPhone(phone)) {
        throw new HttpsError("invalid-argument",
            "Please enter a valid 10-digit mobile number.");
    }

    const razorpay = razorpayClient();

    const order = await razorpay.orders.create({
        amount: book.pricePaise,
        currency: "INR",
        receipt: `${book.id}-${Date.now()}`.slice(0, 40),
        notes: { bookId: book.id, email }
    });

    await db.collection(ORDERS).doc(order.id).set({
        razorpayOrderId: order.id,
        bookId: book.id,
        title: book.title,
        amountPaise: book.pricePaise,
        name,
        email,
        phone,
        status: "created",
        createdAt: FieldValue.serverTimestamp()
    });

    return {
        orderId: order.id,
        amount: book.pricePaise,
        currency: "INR",
        keyId: RAZORPAY_KEY_ID.value(),
        title: book.title,
        name,
        email,
        phone
    };
});


/* =========================================================
   2. VERIFY PAYMENT
   ========================================================= */

exports.verifyBookPayment = onCall(callableOptions, async (request) => {

    const data = request.data || {};
    const orderId = cleanText(data.orderId, 60);
    const paymentId = cleanText(data.paymentId, 60);
    const signature = cleanText(data.signature, 200);

    const expected = crypto
        .createHmac("sha256", RAZORPAY_KEY_SECRET.value())
        .update(`${orderId}|${paymentId}`)
        .digest("hex");

    if (!signaturesMatch(expected, signature)) {
        logger.warn("Bad Razorpay signature", { orderId, paymentId });
        throw new HttpsError("permission-denied",
            "Payment could not be verified.");
    }

    const orderRef = db.collection(ORDERS).doc(orderId);
    const snap = await orderRef.get();
    if (!snap.exists) {
        throw new HttpsError("not-found", "Order not found.");
    }
    const order = snap.data();

    await confirmPayment(razorpayClient(), paymentId, order);

    await orderRef.update({
        status: "paid",
        razorpayPaymentId: paymentId,
        paidAt: FieldValue.serverTimestamp()
    });

    logger.info("Book sold", { orderId, bookId: order.bookId });

    return issueDownloadLink(orderId, order.bookId);
});


/* =========================================================
   3. RECOVER DOWNLOAD (buyer closed the tab / link expired)
   ========================================================= */

exports.recoverBookDownload = onCall(callableOptions, async (request) => {

    const data = request.data || {};
    const paymentId = cleanText(data.paymentId, 60);
    const email = cleanText(data.email, 120).toLowerCase();

    if (!/^pay_[A-Za-z0-9]+$/.test(paymentId) || !isEmail(email)) {
        throw new HttpsError("invalid-argument",
            "Enter the Razorpay payment ID (starts with pay_) " +
            "and the email used while buying.");
    }

    const razorpay = razorpayClient();

    let payment;
    try {
        payment = await razorpay.payments.fetch(paymentId);
    } catch (error) {
        throw new HttpsError("not-found", "Payment not found.");
    }

    const orderRef = db.collection(ORDERS).doc(String(payment.order_id));
    const snap = await orderRef.get();

    if (!snap.exists || snap.data().email !== email) {
        throw new HttpsError("not-found",
            "No purchase found for this payment ID and email.");
    }
    const order = snap.data();

    await confirmPayment(razorpay, paymentId, order);

    await orderRef.update({
        status: "paid",
        razorpayPaymentId: paymentId,
        recoveredAt: FieldValue.serverTimestamp()
    });

    return issueDownloadLink(order.razorpayOrderId, order.bookId);
});


/* =========================================================
   4. DOWNLOAD (streams the private PDF)
   ========================================================= */

exports.downloadBook = onRequest(
    { region: REGION, maxInstances: 10, timeoutSeconds: 300 },
    async (req, res) => {

        res.set("Cache-Control", "no-store");
        res.set("X-Robots-Tag", "noindex");

        const token = String(req.query.t || "");
        if (!/^[a-f0-9]{64}$/.test(token)) {
            res.status(400).send("Invalid download link.");
            return;
        }

        const linkRef = db.collection(DOWNLOADS).doc(token);

        let link;
        try {
            link = await db.runTransaction(async (tx) => {
                const snap = await tx.get(linkRef);
                if (!snap.exists) {
                    throw new Error("missing");
                }
                const value = snap.data();
                if (value.expiresAt.toMillis() < Date.now()) {
                    throw new Error("expired");
                }
                if (value.remaining <= 0) {
                    throw new Error("used");
                }
                tx.update(linkRef, {
                    remaining: value.remaining - 1,
                    lastUsedAt: FieldValue.serverTimestamp()
                });
                return value;
            });
        } catch (error) {
            const messages = {
                missing: "This download link is not valid.",
                expired: "This download link has expired.",
                used: "This download link has been used the maximum number of times."
            };
            res.status(403).send(
                (messages[error.message] || "Download not available.") +
                " Use 'Already paid?' on https://mnmlegals.com/shop.html " +
                "to get a new link."
            );
            return;
        }

        const book = BOOKS[link.bookId];
        const file = getStorage().bucket().file(book.storagePath);

        const [exists] = await file.exists();
        if (!exists) {
            logger.error("Book PDF missing in Storage", { path: book.storagePath });
            res.status(500).send("File not available. Please contact us.");
            return;
        }

        res.set("Content-Type", "application/pdf");
        res.set("Content-Disposition",
            `attachment; filename="${book.downloadFileName}"`);

        file.createReadStream()
            .on("error", (error) => {
                logger.error("Stream failed", error);
                if (!res.headersSent) {
                    res.status(500).end();
                } else {
                    res.end();
                }
            })
            .pipe(res);
    }
);
