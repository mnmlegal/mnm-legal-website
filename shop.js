/* =========================================================
   MNM LEGAL ASSOCIATES — SHOP CHECKOUT (browser side)

   Payment and delivery are handled by the private MNM shop
   Worker on Cloudflare together with Razorpay. This file holds no
   secrets and does not set the price: the Worker charges the list
   price (₹19), or less with a valid coupon (it checks the code itself).
   The PDF can be downloaded once per payment.

   SHOP_API = the Worker's public URL. Leave empty to show
   "Coming Soon" instead of the checkout form.
   ========================================================= */

(function () {

    "use strict";

    const SHOP_API = "https://mnm-book-shop.mnm-book-shop-worker.workers.dev";

    const $ = (id) => document.getElementById(id);

    const closedBox = $("checkoutClosed");
    const openBox = $("checkoutOpen");
    const form = $("checkoutForm");
    const message = $("checkoutMessage");
    const success = $("checkoutSuccess");
    const recoverBox = $("recoverBox");
    const recoverForm = $("recoverForm");
    const recoverMessage = $("recoverMessage");

    if (!form || !/^https:\/\//.test(SHOP_API)) {
        return;     // stays on "Coming Soon"
    }

    closedBox.hidden = true;
    openBox.hidden = false;
    recoverBox.hidden = false;

    const submitButton = form.querySelector("button[type=submit]");
    let submitLabel = submitButton.innerHTML;
    const recoverButton = recoverForm.querySelector("button[type=submit]");
    const recoverLabel = recoverButton.innerHTML;

    const couponInput = $("couponInput");
    const couponApply = $("couponApply");
    const couponMessage = $("couponMessage");
    let appliedCoupon = "";
    let attempt = null;         // { key, id } of the order request being tried

    const newRequestId = () => crypto.randomUUID
        ? crypto.randomUUID()
        : Array.from(crypto.getRandomValues(new Uint8Array(16)),
            (b) => b.toString(16).padStart(2, "0")).join("");

    const LIST_PRICE = 1900;   // display only; the Worker sets the real charge
    const rupees = (paise) => "\u20B9" + Math.round(paise / 100);


    /* ---------- helpers ---------- */

    function say(box, textValue, kind) {
        box.textContent = textValue || "";
        box.classList.toggle("is-error", kind === "error");
        box.classList.toggle("is-ok", kind === "ok");
        box.classList.toggle("is-warning", kind === "warning");
    }

    function busy(button, isBusy, original, label) {
        button.disabled = isBusy;
        button.innerHTML = isBusy
            ? `<i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i> ${label}`
            : original;
    }

    async function api(path, body) {
        let response;
        try {
            response = await fetch(SHOP_API + path, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(body),
                signal: typeof AbortSignal.timeout === "function"
                    ? AbortSignal.timeout(path === "/api/verify" || path === "/api/recover" ? 60000 : 25000)
                    : undefined
            });
        } catch (error) {
            const networkError = new Error("network");
            networkError.network = true;
            throw networkError;
        }
        let data = {};
        try {
            data = await response.json();
        } catch (error) {
            data = {};
        }
        if (!response.ok) {
            const apiError = new Error(data.error || "Something went wrong. Please try again.");
            apiError.status = response.status;
            throw apiError;
        }
        return data;
    }

    function showPrice(amount) {
        const discounted = amount < LIST_PRICE;
        $("checkoutOldPrice").hidden = !discounted;
        $("checkoutOldPrice").textContent = rupees(LIST_PRICE);
        $("checkoutPrice").textContent = rupees(amount);
        // The pay button's text is swapped for a spinner while busy, so keep
        // its label in submitLabel and only redraw it when the button is idle.
        submitLabel = `<i class="fa-solid fa-lock" aria-hidden="true"></i> Pay ${rupees(amount)} securely`;
        if (!submitButton.disabled) {
            submitButton.innerHTML = submitLabel;
        }
    }

    function showDownload(result, paymentId) {
        const token = new URL(result.downloadUrl).searchParams.get("t");
        const downloadForm = $("downloadForm");
        downloadForm.action = SHOP_API + "/download/file";
        $("downloadToken").value = token;
        $("downloadButton").disabled = false;
        downloadForm.onsubmit = () => {
            say($("downloadExpiry"),
                "Your download has started. Save the PDF on your device. If it does not " +
                "download, tap the button again: it keeps working for 24 hours.", "ok");
        };
        const expires = new Date(result.expiresAt);
        $("downloadExpiry").textContent =
            "If you do not download now, this link stays valid until " +
            expires.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) + ".";
        $("paymentIdText").textContent = paymentId;
        $("downloadLanguage").textContent = result.language ? `(${result.language} edition)` : "";
        form.hidden = true;
        success.hidden = false;
        success.focus();
    }

    const emailOk = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);
    const phoneOk = (value) => /^(?:\+?91|0)?[6-9]\d{9}$/.test(value.replace(/[\s\-()]/g, ""));


    /* ---------- coupon ---------- */

    async function applyCoupon() {
        const code = (couponInput.value || "").trim().toUpperCase();
        if (!code) {
            appliedCoupon = "";
            showPrice(LIST_PRICE);
            say(couponMessage, "");
            return true;
        }
        couponApply.disabled = true;
        try {
            const result = await api("/api/coupon", { code });
            appliedCoupon = result.code;
            couponInput.value = result.code;
            showPrice(result.amount);
            say(couponMessage, `Coupon ${result.code} applied: ${rupees(result.discount)} off.`, "ok");
            return true;
        } catch (error) {
            appliedCoupon = "";
            showPrice(LIST_PRICE);
            say(couponMessage, error.network
                ? "Could not connect. Please check your internet and try again."
                : error.message, "error");
            return false;
        } finally {
            couponApply.disabled = false;
        }
    }

    couponApply.addEventListener("click", applyCoupon);
    couponInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
            event.preventDefault();
            applyCoupon();
        }
    });
    couponInput.addEventListener("input", () => {
        if (appliedCoupon && couponInput.value.trim().toUpperCase() !== appliedCoupon) {
            appliedCoupon = "";
            showPrice(LIST_PRICE);
            say(couponMessage, "Press Apply to use this coupon.", "warning");
        }
    });


    /* ---------- checkout ---------- */

    form.addEventListener("submit", async (event) => {
        event.preventDefault();

        const data = Object.fromEntries(new FormData(form));
        data.name = (data.name || "").trim();
        data.email = (data.email || "").trim();
        data.phone = (data.phone || "").trim();

        if (data.lang !== "hi" && data.lang !== "en") {
            say(message, "Please select the book language: Hindi or English.", "error");
            form.querySelector("input[name=lang]").focus();
            return;
        }
        if (data.name.length < 2) {
            say(message, "Please enter your full name.", "error");
            form.name.focus();
            return;
        }
        if (!emailOk(data.email)) {
            say(message, "Please enter a valid email address.", "error");
            form.email.focus();
            return;
        }
        if (!phoneOk(data.phone)) {
            say(message, "Please enter a valid 10-digit Indian mobile number.", "error");
            form.phone.focus();
            return;
        }
        const typedCoupon = (couponInput.value || "").trim().toUpperCase();
        if (typedCoupon !== appliedCoupon && !(await applyCoupon())) {
            couponInput.focus();
            return;
        }
        data.coupon = appliedCoupon;

        if (typeof window.Razorpay !== "function") {
            say(message, "The payment window could not load. Check your internet connection and refresh the page.", "error");
            return;
        }

        say(message, "");
        busy(submitButton, true, submitLabel, "Starting payment…");

        // Same details = same id, so a retry returns the same order, not a second one.
        const attemptKey = JSON.stringify(data);
        if (!attempt || attempt.key !== attemptKey) {
            attempt = { key: attemptKey, id: newRequestId() };
        }

        let order;
        try {
            order = await api("/api/order", { ...data, requestId: attempt.id });
            showPrice(order.amount);
        } catch (error) {
            busy(submitButton, false, submitLabel);
            say(message, error.network
                ? "Could not connect. Please check your internet and try again."
                : error.message, "error");
            return;
        }

        const checkout = new window.Razorpay({
            key: order.keyId,
            order_id: order.orderId,
            amount: order.amount,
            currency: order.currency,
            name: "MNM Legal Associates",
            description: order.title,
            image: "https://mnmlegals.com/images/logo.png",
            prefill: order.prefill,
            theme: { color: "#101d30" },
            modal: {
                ondismiss: () => {
                    busy(submitButton, false, submitLabel);
                    say(message, "Payment window closed. No money was taken unless you completed the payment.", "warning");
                }
            },
            handler: async (response) => {
                busy(submitButton, true, submitLabel, "Verifying payment…");
                say(message, "Payment received. Verifying with Razorpay, please wait…", "ok");

                try {
                    const result = await api("/api/verify", {
                        razorpay_order_id: response.razorpay_order_id,
                        razorpay_payment_id: response.razorpay_payment_id,
                        razorpay_signature: response.razorpay_signature
                    });
                    busy(submitButton, false, submitLabel);
                    say(message, "");
                    showDownload(result, response.razorpay_payment_id);
                } catch (error) {
                    busy(submitButton, false, submitLabel);
                    say(message,
                        "We could not confirm your payment right now. " +
                        "PLEASE DO NOT PAY AGAIN. Your payment ID is " +
                        response.razorpay_payment_id + ". Wait a few minutes, then use " +
                        "“Already paid? Recover download” below with this payment ID " +
                        "and your email.",
                        "error");
                    recoverBox.open = true;
                    recoverForm.paymentId.value = response.razorpay_payment_id;
                    recoverForm.email.value = data.email;
                }
            }
        });

        checkout.on("payment.failed", (response) => {
            const reason = response && response.error && response.error.description;
            say(message, "Payment failed" + (reason ? `: ${reason}` : ".") +
                " No download link is issued for a failed payment. You can try again.", "error");
        });

        checkout.open();
    });


    /* ---------- recover ---------- */

    recoverForm.addEventListener("submit", async (event) => {
        event.preventDefault();

        const paymentId = (recoverForm.paymentId.value || "").trim();
        const email = (recoverForm.email.value || "").trim();

        if (!/^pay_[A-Za-z0-9]+$/.test(paymentId)) {
            say(recoverMessage, "The payment ID starts with pay_", "error");
            recoverForm.paymentId.focus();
            return;
        }
        if (!emailOk(email)) {
            say(recoverMessage, "Please enter a valid email address.", "error");
            recoverForm.email.focus();
            return;
        }

        say(recoverMessage, "");
        busy(recoverButton, true, recoverLabel, "Checking…");

        try {
            const result = await api("/api/recover", { paymentId, email });
            say(recoverMessage, "Purchase found. Your download link is shown above.", "ok");
            showDownload(result, paymentId);
            $("checkout").scrollIntoView({ behavior: "smooth", block: "start" });
        } catch (error) {
            say(recoverMessage, error.network
                ? "Could not connect. Please check your internet and try again."
                : error.message, "error");
        } finally {
            busy(recoverButton, false, recoverLabel);
        }
    });

})();
