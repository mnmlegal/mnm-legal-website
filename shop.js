/* =========================================================
   MNM LEGAL ASSOCIATES — SHOP (BROWSER SIDE)
   Razorpay Checkout + Firebase callable functions.
   No secret keys live here: the server creates the order,
   checks the payment and issues the download link.
   ========================================================= */

/* ---------------------------------------------------------
   SHOP SWITCH
   false = page shows "Coming Soon" and nothing can be bought.
   Set to true only AFTER the Firebase functions are deployed
   and a ₹1 test purchase has worked.
   --------------------------------------------------------- */
const SHOP_OPEN = false;

import { app } from "/firebase-config.js";

import {
    getFunctions,
    httpsCallable
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-functions.js";

const functions = getFunctions(app, "asia-south1");

const createBookOrder = httpsCallable(functions, "createBookOrder");
const verifyBookPayment = httpsCallable(functions, "verifyBookPayment");
const recoverBookDownload = httpsCallable(functions, "recoverBookDownload");

const dialog = document.getElementById("checkoutDialog");
const checkoutForm = document.getElementById("checkoutForm");
const recoverForm = document.getElementById("recoverForm");

let currentBookId = null;


/* ---------- helpers ---------- */

function setMessage(form, text, kind) {
    const box = form.querySelector(".form-message");
    box.textContent = text || "";
    box.classList.toggle("is-error", kind === "error");
    box.classList.toggle("is-ok", kind === "ok");
}

function setBusy(form, busy, label) {
    const button = form.querySelector("button[type=submit]");
    if (!button.dataset.label) {
        button.dataset.label = button.innerHTML;
    }
    button.disabled = busy;
    button.innerHTML = busy
        ? `<i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i> ${label}`
        : button.dataset.label;
}

function friendlyError(error) {
    if (error && error.code && error.message &&
        !String(error.code).endsWith("internal")) {
        return error.message;
    }
    return "Something went wrong. Please try again, or contact us " +
        "at +91 98981 72734 if money was deducted.";
}

function showStep(name) {
    dialog.querySelectorAll(".dialog-step").forEach((step) => {
        step.hidden = step.dataset.step !== name;
    });
}

function showDownload(result, paymentId) {
    document.getElementById("downloadLink").href = result.downloadUrl;
    document.getElementById("downloadInfo").textContent =
        `This link works ${result.downloads} times for ${result.validDays} days.`;
    document.getElementById("paymentIdText").textContent = paymentId;
    showStep("success");
    if (!dialog.open) {
        dialog.showModal();
    }
}

function validate(data) {
    if ((data.name || "").trim().length < 2) {
        return "Please enter your full name.";
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test((data.email || "").trim())) {
        return "Please enter a valid email address.";
    }
    if (!/^(\+?91)?[6-9]\d{9}$/.test((data.phone || "").replace(/[\s-]/g, ""))) {
        return "Please enter a valid 10-digit mobile number.";
    }
    return "";
}


/* ---------- open the shop ---------- */

if (SHOP_OPEN) {
    document.querySelectorAll("[data-open-checkout]").forEach((button) => {
        button.disabled = false;
        button.innerHTML =
            '<i class="fa-solid fa-cart-shopping" aria-hidden="true"></i> Buy Now';
    });
    document.getElementById("recoverBox").hidden = false;
}


/* ---------- open / close dialog ---------- */

document.querySelectorAll("[data-open-checkout]").forEach((button) => {
    button.addEventListener("click", () => {
        if (!SHOP_OPEN) {
            return;
        }
        const card = button.closest("[data-book-id]");
        currentBookId = card.dataset.bookId;

        const price = card.querySelector(".book-price");
        dialog.querySelector("[data-price]").textContent =
            price ? price.textContent : "";

        setMessage(checkoutForm, "");
        showStep("details");
        dialog.showModal();
    });
});

dialog.querySelector("[data-close-dialog]")
    .addEventListener("click", () => dialog.close());

dialog.addEventListener("click", (event) => {
    if (event.target === dialog) {
        dialog.close();
    }
});


/* ---------- checkout ---------- */

checkoutForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const data = Object.fromEntries(new FormData(checkoutForm));
    const problem = validate(data);
    if (problem) {
        setMessage(checkoutForm, problem, "error");
        return;
    }

    if (typeof window.Razorpay !== "function") {
        setMessage(checkoutForm,
            "Payment window could not load. Check your internet and refresh.",
            "error");
        return;
    }

    setMessage(checkoutForm, "");
    setBusy(checkoutForm, true, "Please wait…");

    let order;
    try {
        order = (await createBookOrder({ bookId: currentBookId, ...data })).data;
    } catch (error) {
        setBusy(checkoutForm, false);
        setMessage(checkoutForm, friendlyError(error), "error");
        return;
    }

    /* Razorpay opens its own window; close ours so they don't overlap. */
    dialog.close();

    const razorpay = new window.Razorpay({
        key: order.keyId,
        order_id: order.orderId,
        amount: order.amount,
        currency: order.currency,
        name: "MNM Legal Associates",
        description: order.title,
        image: "/images/logo.png",
        prefill: {
            name: order.name,
            email: order.email,
            contact: order.phone
        },
        theme: { color: "#101d30" },
        modal: {
            ondismiss: () => {
                setBusy(checkoutForm, false);
                setMessage(checkoutForm, "Payment was cancelled.", "error");
                showStep("details");
                dialog.showModal();
            }
        },
        handler: async (response) => {
            setMessage(checkoutForm, "Payment received. Preparing your download…", "ok");
            showStep("details");
            dialog.showModal();

            try {
                const result = (await verifyBookPayment({
                    orderId: response.razorpay_order_id,
                    paymentId: response.razorpay_payment_id,
                    signature: response.razorpay_signature
                })).data;

                setBusy(checkoutForm, false);
                showDownload(result, response.razorpay_payment_id);
            } catch (error) {
                setBusy(checkoutForm, false);
                setMessage(checkoutForm,
                    friendlyError(error) + " Your payment ID is " +
                    response.razorpay_payment_id + ". Use 'Already paid?' " +
                    "on this page with this ID.",
                    "error");
            }
        }
    });

    razorpay.on("payment.failed", (response) => {
        const reason = response && response.error && response.error.description;
        setMessage(checkoutForm,
            "Payment failed" + (reason ? `: ${reason}` : "."), "error");
    });

    razorpay.open();
});


/* ---------- already paid ---------- */

recoverForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const data = Object.fromEntries(new FormData(recoverForm));
    data.paymentId = (data.paymentId || "").trim();
    data.email = (data.email || "").trim();

    if (!/^pay_[A-Za-z0-9]+$/.test(data.paymentId)) {
        setMessage(recoverForm, "Payment ID starts with pay_", "error");
        return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(data.email)) {
        setMessage(recoverForm, "Please enter a valid email address.", "error");
        return;
    }

    setMessage(recoverForm, "");
    setBusy(recoverForm, true, "Checking…");

    try {
        const result = (await recoverBookDownload(data)).data;
        setMessage(recoverForm, "Found your purchase.", "ok");
        showDownload(result, data.paymentId);
    } catch (error) {
        setMessage(recoverForm, friendlyError(error), "error");
    } finally {
        setBusy(recoverForm, false);
    }
});
