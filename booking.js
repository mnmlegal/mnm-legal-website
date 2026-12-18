/* =========================================================
   MNM LEGAL ASSOCIATES — ONLINE CONSULTATION BOOKING
   Talks to the same Cloudflare Worker as the e-book shop.
   Prices and free slots come from the Worker; nothing here
   can change what is charged.
   ========================================================= */

(function () {
    "use strict";

    const API = "https://mnm-book-shop.mnm-book-shop-worker.workers.dev";
    const OFFICE_EMAIL_ENDPOINT = "https://formsubmit.co/ajax/mnmlegal.in@gmail.com";
    const PRICES = { 30: "₹500", 60: "₹1,000" };

    const $ = (id) => document.getElementById(id);
    const app = $("bookApp");
    if (!app) {
        return;
    }

    const state = {
        minutes: 30,
        days: [],
        date: null,
        slot: null,          // { ts, time, long }
        pending: null        // last order, reused if the same slot is retried
    };

    /* ---------- helpers ---------- */

    async function call(path, body) {
        let response;
        try {
            response = await fetch(API + path, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(body || {})
            });
        } catch {
            throw Object.assign(new Error("Could not connect. Please check your internet and try again."), { status: 0 });
        }
        let data = {};
        try { data = await response.json(); } catch { /* empty */ }
        if (!response.ok) {
            throw Object.assign(new Error(data.error || "Something went wrong. Please try again."), { status: response.status });
        }
        return data;
    }

    function dayLabel(date) {
        const d = new Date(date + "T00:00:00Z");
        return {
            week: d.toLocaleDateString("en-IN", { weekday: "short", timeZone: "UTC" }),
            day: d.toLocaleDateString("en-IN", { day: "numeric", timeZone: "UTC" }),
            month: d.toLocaleDateString("en-IN", { month: "short", timeZone: "UTC" }),
            long: d.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
        };
    }

    function time12(hhmm) {
        const [h, m] = hhmm.split(":").map(Number);
        const suffix = h >= 12 ? "PM" : "AM";
        return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${suffix}`;
    }

    function showError(message) {
        const el = $("bookError");
        el.textContent = message || "";
        el.hidden = !message;
    }

    function slotsForDay(day) {
        return day.slots.filter((s) => state.minutes === 30 || s.long);
    }

    /* ---------- rendering ---------- */

    function renderPlans() {
        app.querySelectorAll(".plan").forEach((btn) => {
            const on = Number(btn.dataset.min) === state.minutes;
            btn.classList.toggle("active", on);
            btn.setAttribute("aria-checked", on ? "true" : "false");
        });
    }

    function renderDates() {
        const box = $("dates");
        box.innerHTML = "";
        if (state.loadFailed) {
            box.innerHTML = '<p class="book-muted">Online booking is not available right now. Please call or WhatsApp +91 98981 72734.</p>';
            return;
        }
        const usable = state.days.filter((d) => slotsForDay(d).length);
        if (!usable.length) {
            box.innerHTML = '<p class="book-muted">No free times in the next two weeks. Please call +91 98981 72734.</p>';
            state.date = null;
            return;
        }
        if (!usable.some((d) => d.date === state.date)) {
            state.date = usable[0].date;
        }
        for (const d of usable) {
            const l = dayLabel(d.date);
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "date-chip" + (d.date === state.date ? " active" : "");
            btn.setAttribute("role", "radio");
            btn.setAttribute("aria-checked", d.date === state.date ? "true" : "false");
            btn.setAttribute("aria-label", l.long);
            btn.innerHTML = `<small>${l.week}</small><strong>${l.day}</strong><small>${l.month}</small>`;
            btn.addEventListener("click", () => {
                state.date = d.date;
                state.slot = null;
                render();
            });
            box.appendChild(btn);
        }
    }

    function renderTimes() {
        const box = $("times");
        box.innerHTML = "";
        const day = state.days.find((d) => d.date === state.date);
        if (!day) {
            box.innerHTML = '<p class="book-muted">Select a date first.</p>';
            return;
        }
        for (const s of slotsForDay(day)) {
            const btn = document.createElement("button");
            btn.type = "button";
            const on = state.slot && state.slot.ts === s.ts;
            btn.className = "time-chip" + (on ? " active" : "");
            btn.setAttribute("role", "radio");
            btn.setAttribute("aria-checked", on ? "true" : "false");
            btn.textContent = time12(s.time);
            btn.addEventListener("click", () => {
                state.slot = s;
                render();
                if (window.innerWidth < 900) {
                    $("bookForm").scrollIntoView({ behavior: "smooth", block: "start" });
                }
            });
            box.appendChild(btn);
        }
    }

    function renderSummary() {
        const btn = $("payBtn");
        if (!state.slot) {
            $("summary").textContent = "No time selected yet.";
            btn.disabled = true;
            btn.textContent = "Select a time to continue";
            return;
        }
        const l = dayLabel(state.date);
        $("summary").innerHTML =
            `<strong>${state.minutes}-minute video consultation</strong><br>` +
            `${l.long}, ${time12(state.slot.time)} IST<br>Fee: ${PRICES[state.minutes]}`;
        btn.disabled = false;
        btn.textContent = `Pay ${PRICES[state.minutes]} & Book`;
    }

    function render() {
        renderPlans();
        renderDates();
        renderTimes();
        renderSummary();
    }

    async function loadSlots(keepMessage) {
        try {
            const data = await call("/api/booking/slots");
            state.loadFailed = false;
            state.days = data.days || [];
            if (state.slot && !state.days.some((d) => d.slots.some((s) => s.ts === state.slot.ts))) {
                state.slot = null;
            }
            if (!keepMessage) {
                showError("");
            }
        } catch (error) {
            state.days = [];
            state.loadFailed = true;
        }
        render();
    }

    /* ---------- after payment ---------- */

    function calendarLink(b) {
        const fmt = (ts) => new Date(ts * 1000).toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
        const params = new URLSearchParams({
            action: "TEMPLATE",
            text: "Video consultation – MNM Legal Associates",
            dates: `${fmt(b.start)}/${fmt(b.start + b.minutes * 60)}`,
            details: "The Google Meet link will be sent on WhatsApp. Office: +91 98981 72734"
        });
        return "https://calendar.google.com/calendar/render?" + params.toString();
    }

    function notifyOffice(b, brief) {
        // Best effort: the booking is already saved and visible in Razorpay.
        try {
            fetch(OFFICE_EMAIL_ENDPOINT, {
                method: "POST",
                headers: { "Content-Type": "application/json", "Accept": "application/json" },
                body: JSON.stringify({
                    _subject: `PAID CONSULTATION BOOKED - ${b.slot}`,
                    _template: "table",
                    Status: b.status === "confirmed" ? "Confirmed" : "PAID – SLOT CLASH, PLEASE RESCHEDULE",
                    Slot: b.slot,
                    Duration: `${b.minutes} minutes`,
                    Fee: `₹${b.amount / 100}`,
                    Name: b.name,
                    Phone: b.phone,
                    Email: b.email || "-",
                    City: b.city,
                    Matter: b.matter,
                    Language: b.lang,
                    Brief: brief || "-",
                    "Payment ID": b.paymentId
                })
            }).catch(() => {});
        } catch { /* ignore */ }
    }

    function showDone(b, brief) {
        app.hidden = true;
        const done = $("bookDone");
        done.hidden = false;
        if (b.status === "reschedule") {
            $("doneTitle").textContent = "Payment received – we will fix a new time";
            $("doneText").textContent = "Your payment went through, but the time you chose was taken just before it was confirmed. Our office will call you shortly to fix another time. You do not need to pay again.";
        } else {
            $("doneText").textContent = `Thank you, ${b.name}. Your payment was successful.`;
        }
        const rows = [
            ["Date & time", b.slot],
            ["Duration", `${b.minutes} minutes`],
            ["Fee paid", `₹${(b.amount / 100).toLocaleString("en-IN")}`],
            ["Payment ID", b.paymentId]
        ];
        $("doneList").innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd></dd>`).join("");
        $("doneList").querySelectorAll("dd").forEach((dd, i) => { dd.textContent = rows[i][1]; });
        $("calLink").href = calendarLink(b);
        $("calLink").hidden = b.status !== "confirmed";
        $("receiptWa").href = `https://wa.me/${OFFICE.whatsapp}?text=${encodeURIComponent(receiptText(b))}`;
        $("receiptBtn").onclick = () => downloadReceipt(b);
        done.focus();
        done.scrollIntoView({ behavior: "smooth", block: "start" });
        notifyOffice(b, brief);
    }

    /* ---------- receipt ---------- */

    const OFFICE = {
        name: "MNM Legal Associates",
        line1: "Office 511, Vedmata Co-operative Housing Society,",
        line2: "IOC Road, Chandkheda, Ahmedabad, Gujarat 382424",
        phone: "+91 98981 72734",
        whatsapp: "919898172734"
    };

    function receiptRows(b) {
        const paidOn = new Date().toLocaleString("en-IN", {
            day: "numeric", month: "short", year: "numeric",
            hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata"
        }) + " IST";
        return [
            ["Receipt No.", "MNM-" + String(b.bookingId).slice(0, 8).toUpperCase()],
            ["Paid on", paidOn],
            ["Client name", b.name],
            ["Mobile", b.phone],
            ["Service", `Video consultation (${b.minutes} minutes)`],
            ["Consultation slot", b.slot],
            ["Amount paid", `Rs. ${(b.amount / 100).toLocaleString("en-IN")}.00`],
            ["Payment mode", "Online (Razorpay)"],
            ["Payment ID", b.paymentId]
        ];
    }

    function receiptText(b) {
        return ["*Payment Receipt – MNM Legal Associates*", ""]
            .concat(receiptRows(b).map(([k, v]) => `${k}: ${v}`))
            .concat(["", "Please share the Google Meet link for my consultation."])
            .join("\n");
    }

    function loadImage(src) {
        return new Promise((resolve) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = () => resolve(null);
            img.src = src;
        });
    }

    async function drawReceipt(b) {
        const W = 1000, H = 1280, c = document.createElement("canvas");
        c.width = W; c.height = H;
        const g = c.getContext("2d");
        const serif = (w, px) => `${w} ${px}px Georgia, "Times New Roman", serif`;
        const sans = (w, px) => `${w} ${px}px Arial, Helvetica, sans-serif`;

        g.fillStyle = "#ffffff"; g.fillRect(0, 0, W, H);
        g.fillStyle = "#101d30"; g.fillRect(0, 0, W, 220);
        g.fillStyle = "#c3a16b"; g.fillRect(0, 220, W, 6);

        const logo = await loadImage("/images/logo.png");
        const x0 = logo ? 210 : 60;
        if (logo) { g.drawImage(logo, 60, 50, 120, 120); }
        g.fillStyle = "#c3a16b"; g.font = serif("bold", 46);
        g.fillText(OFFICE.name, x0, 105);
        g.fillStyle = "#ffffff"; g.font = sans("normal", 22);
        g.fillText(OFFICE.line1, x0, 145);
        g.fillText(OFFICE.line2, x0, 175);

        g.fillStyle = "#101d30"; g.font = serif("bold", 40);
        g.fillText("PAYMENT RECEIPT", 60, 300);
        g.fillStyle = "#1f8f4e"; g.font = sans("bold", 26);
        g.fillText(b.status === "confirmed" ? "PAID  ·  BOOKING CONFIRMED" : "PAID  ·  TIME TO BE RESCHEDULED", 60, 345);

        let y = 420;
        for (const [k, v] of receiptRows(b)) {
            g.fillStyle = "#6b6b6b"; g.font = sans("normal", 24);
            g.fillText(k, 60, y);
            const big = k === "Amount paid";
            g.fillStyle = "#101d30"; g.font = sans(big ? "bold" : "normal", big ? 30 : 26);
            let text = String(v);
            const full = text;
            while (g.measureText(text).width > 560 && text.length > 4) { text = text.slice(0, -2); }
            if (text !== full) { text += "…"; }
            g.fillText(text, 380, y);
            g.strokeStyle = "#e6e0d4"; g.lineWidth = 1;
            g.beginPath(); g.moveTo(60, y + 26); g.lineTo(W - 60, y + 26); g.stroke();
            y += 78;
        }

        g.fillStyle = "#6b6b6b"; g.font = sans("normal", 21);
        g.fillText("The Google Meet link will be sent on WhatsApp before the consultation.", 60, H - 150);
        g.fillText("This is a computer-generated receipt and does not need a signature.", 60, H - 115);
        g.fillStyle = "#101d30"; g.font = sans("bold", 22);
        g.fillText(`${OFFICE.phone}   ·   mnmlegals.com`, 60, H - 60);
        return c;
    }

    async function downloadReceipt(b) {
        const btn = $("receiptBtn");
        btn.disabled = true;
        try {
            const canvas = await drawReceipt(b);
            const blob = await new Promise((r) => canvas.toBlob(r, "image/png"));
            const name = `MNM-Receipt-${b.paymentId}.png`;
            const file = new File([blob], name, { type: "image/png" });
            if (/Android|iPhone|iPad/i.test(navigator.userAgent) &&
                navigator.canShare && navigator.canShare({ files: [file] })) {
                try { await navigator.share({ files: [file], title: "Payment receipt" }); return; } catch { /* fall back to download */ }
            }
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url; a.download = name;
            document.body.appendChild(a); a.click(); a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 5000);
        } finally {
            btn.disabled = false;
        }
    }

    /* ---------- checkout ---------- */

    function openCheckout(order, brief) {
        if (typeof window.Razorpay !== "function") {
            showError("The payment window could not load. Please refresh the page and try again.");
            return;
        }
        const btn = $("payBtn");
        const rzp = new window.Razorpay({
            key: order.keyId,
            order_id: order.orderId,
            amount: order.amount,
            currency: order.currency,
            name: "MNM Legal Associates",
            description: `${order.title} – ${order.slot}`,
            prefill: order.prefill,
            theme: { color: "#101d30" },
            timeout: 900,
            modal: {
                ondismiss: () => {
                    btn.disabled = false;
                    renderSummary();
                    showError(`Payment not completed. Your slot is held for about ${order.holdMinutes} minutes – press the button again to pay.`);
                }
            },
            handler: async (response) => {
                btn.disabled = true;
                btn.textContent = "Confirming your booking…";
                try {
                    const booking = await call("/api/booking/verify", response);
                    state.pending = null;
                    showDone(booking, brief);
                } catch (error) {
                    showError(`${error.message} If money was deducted, please do not pay again – call +91 98981 72734 with payment ID ${response.razorpay_payment_id}.`);
                    btn.disabled = false;
                    renderSummary();
                }
            }
        });
        rzp.on("payment.failed", () => {
            showError("The payment failed. No booking was made. You can try again or use another payment method.");
        });
        rzp.open();
    }

    async function submit(event) {
        event.preventDefault();
        showError("");
        const form = $("bookForm");
        if (!state.slot) {
            showError("Please select a date and time.");
            return;
        }
        if (!form.reportValidity()) {
            return;
        }
        const fields = {
            name: form.name.value.trim(),
            phone: form.phone.value.trim(),
            email: form.email.value.trim(),
            city: form.city.value.trim(),
            matter: form.matter.value,
            lang: form.lang.value,
            minutes: state.minutes,
            start: state.slot.ts
        };
        const brief = form.brief.value.trim();
        const key = `${fields.minutes}|${fields.start}`;

        if (state.pending && state.pending.key === key) {
            openCheckout(state.pending.order, brief);
            return;
        }

        const btn = $("payBtn");
        btn.disabled = true;
        btn.textContent = "Opening secure payment…";
        try {
            const order = await call("/api/booking/order", fields);
            state.pending = { key, order };
            openCheckout(order, brief);
        } catch (error) {
            showError(error.message);
            btn.disabled = false;
            if (error.status === 409) {
                state.slot = null;
                await loadSlots(true);
            } else {
                renderSummary();
            }
        }
    }

    /* ---------- start ---------- */

    app.querySelectorAll(".plan").forEach((btn) => {
        btn.addEventListener("click", () => {
            state.minutes = Number(btn.dataset.min);
            if (state.slot && state.minutes === 60 && !state.slot.long) {
                state.slot = null;
            }
            state.pending = null;
            render();
        });
    });
    $("bookForm").addEventListener("submit", submit);
    loadSlots();
})();
