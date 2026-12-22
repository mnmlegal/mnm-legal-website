/* =========================================================
   MNM LEGAL ASSOCIATES
   DASHBOARD PRACTICE SUMMARY

   Live overview cards on the dashboard: active clients, open
   cases, hearings this week, limitation deadlines and fees
   outstanding. Reads data only through the existing module
   cloud functions (which enforce administrator access) and
   only after the dashboard has revealed its protected content.
   Each card loads independently; a failure shows "—".
   ========================================================= */

import { auth } from "./firebase-config.js";
import { verifyStaffAccess } from "./auth.js";

const BOOKING_API = "https://mnm-book-shop.mnm-book-shop-worker.workers.dev/api/booking/admin";

const CARDS = [
    { id: "consults", label: "Consultations Today", icon: "fa-video", href: "/consultations.html" },
    { id: "clients", label: "Active Clients", icon: "fa-users", href: "/clients.html" },
    { id: "cases", label: "Open Cases", icon: "fa-briefcase", href: "/cases.html" },
    { id: "hearings", label: "Hearings · Next 7 Days", icon: "fa-gavel", href: "/calendar.html" },
    { id: "deadlines", label: "Limitation Deadlines", icon: "fa-hourglass-half", href: "/cases.html" },
    { id: "fees", label: "Fees Outstanding", icon: "fa-indian-rupee-sign", href: "/finance.html" }
];

const STYLE = `
.mnm-summary { margin: 0 0 32px; }
.mnm-summary-head { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; flex-wrap: wrap; margin-bottom: 16px; }
.mnm-summary-head h2 { margin: 0; color: var(--navy, #101d30); }
.mnm-summary-head p { margin: 4px 0 0; color: var(--muted, #64748b); }
.mnm-summary-refresh { border: 1px solid var(--border, #e1ded6); background: #fff; border-radius: 8px; padding: 8px 14px; font-family: inherit; font-size: 14px; font-weight: 600; cursor: pointer; color: var(--navy, #101d30); }
.mnm-summary-refresh:disabled { opacity: .6; cursor: wait; }
.mnm-summary-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 16px; }
.mnm-summary-card { display: block; background: #fff; border: 1px solid var(--border, #e1ded6); border-radius: var(--radius, 12px); padding: 18px 20px; text-decoration: none; color: var(--text, #263345); transition: border-color .2s, box-shadow .2s; }
.mnm-summary-card:hover { border-color: var(--gold, #c3a16b); box-shadow: 0 8px 22px rgba(16, 29, 48, .08); }
.mnm-summary-card:focus-visible { outline: 2px solid var(--gold-dark, #80612e); outline-offset: 2px; }
.mnm-summary-card i { color: var(--gold-dark, #80612e); font-size: 18px; }
.mnm-summary-card p { margin: 10px 0 4px; font-size: 14px; color: var(--muted, #64748b); }
.mnm-summary-card strong { display: block; font-size: 30px; line-height: 1.1; color: var(--navy, #101d30); }
.mnm-summary-card small { display: block; margin-top: 6px; font-size: 13px; color: var(--muted, #64748b); min-height: 1.2em; }
.mnm-summary-card small.is-alert { color: var(--red, #b91c1c); font-weight: 600; }
`;

const rupees = paise =>
    "₹" + Math.round(paise / 100).toLocaleString("en-IN");

let loading = false;
let mounted = false;

function mount() {
    const modules = document.querySelector("[aria-labelledby='modulesHeading']");

    if (!modules || mounted) return Boolean(mounted);

    const style = document.createElement("style");
    style.textContent = STYLE;
    document.head.appendChild(style);

    const section = document.createElement("section");
    section.className = "mnm-summary";
    section.setAttribute("aria-labelledby", "summaryHeading");

    const head = document.createElement("div");
    head.className = "mnm-summary-head";

    const titles = document.createElement("div");
    const h2 = document.createElement("h2");
    h2.id = "summaryHeading";
    h2.textContent = "Practice Overview";
    const sub = document.createElement("p");
    sub.id = "summaryUpdated";
    sub.textContent = "Loading live figures…";
    titles.append(h2, sub);

    const refresh = document.createElement("button");
    refresh.type = "button";
    refresh.className = "mnm-summary-refresh";
    refresh.id = "summaryRefresh";
    refresh.textContent = "Refresh";
    refresh.addEventListener("click", load);

    head.append(titles, refresh);

    const grid = document.createElement("div");
    grid.className = "mnm-summary-grid";

    CARDS.forEach(card => {
        const link = document.createElement("a");
        link.className = "mnm-summary-card";
        link.href = card.href;

        const icon = document.createElement("i");
        icon.className = `fa-solid ${card.icon}`;
        icon.setAttribute("aria-hidden", "true");

        const label = document.createElement("p");
        label.textContent = card.label;

        const value = document.createElement("strong");
        value.id = `summary-${card.id}`;
        value.textContent = "…";

        const note = document.createElement("small");
        note.id = `summary-${card.id}-note`;

        link.append(icon, label, value, note);
        grid.appendChild(link);
    });

    section.append(head, grid);
    modules.insertAdjacentElement("beforebegin", section);
    mounted = true;
    return true;
}

function show(id, value, note = "", alert = false) {
    const valueNode = document.getElementById(`summary-${id}`);
    const noteNode = document.getElementById(`summary-${id}-note`);
    if (valueNode) valueNode.textContent = value;
    if (noteNode) {
        noteNode.textContent = note;
        noteNode.classList.toggle("is-alert", alert);
    }
}

async function load() {
    if (loading) return;
    loading = true;

    const refresh = document.getElementById("summaryRefresh");
    if (refresh) refresh.disabled = true;

    try {
        await auth.authStateReady();
        const user = auth.currentUser;
        if (!user) return;

        const profile = await verifyStaffAccess(user);
        if (profile?.role !== "admin") {
            document.querySelector(".mnm-summary")?.remove();
            return;
        }

        const [clients, cases, invoices, consults] = await Promise.allSettled([
            import("./clients-cloud.js").then(m => m.getClientStatistics()),
            import("./cases-cloud.js").then(m => m.getCaseStatistics()),
            import("./invoice-cloud.js").then(m => m.fetchInvoiceReconciliation()),
            user.getIdToken().then(token => fetch(`${BOOKING_API}?days=7`, {
                headers: { Authorization: `Bearer ${token}` }, cache: "no-store"
            })).then(r => { if (!r.ok) throw new Error("bookings"); return r.json(); })
        ]);

        if (auth.currentUser?.uid !== user.uid) return;

        if (clients.status === "fulfilled") {
            const s = clients.value;
            show("clients", s.active, `${s.total} total · ${s.newThisMonth} new this month`);
        } else {
            show("clients", "—", "Could not load");
        }

        if (cases.status === "fulfilled") {
            const s = cases.value;
            const open = s.active ?? 0;
            show("cases", open, s.urgent ? `${s.urgent} urgent` : `${s.newThisMonth} new this month`, s.urgent > 0);
            show(
                "hearings",
                s.hearingsNextSevenDays,
                s.overdueHearings ? `${s.overdueHearings} past date not updated` : `${s.hearingsToday} today`,
                s.overdueHearings > 0
            );
            show(
                "deadlines",
                s.upcomingDeadlines,
                s.overdueDeadlines ? `${s.overdueDeadlines} overdue` : "none overdue",
                s.overdueDeadlines > 0
            );
        } else {
            ["cases", "hearings", "deadlines"].forEach(id => show(id, "—", "Could not load"));
        }

        if (invoices.status === "fulfilled") {
            const live = invoices.value.filter(i => i.recordStatus !== "cancelled");
            const due = live.filter(i => i.ledgerOutstandingPaise > 0);
            const total = due.reduce((sum, i) => sum + i.ledgerOutstandingPaise, 0);
            show("fees", rupees(total), `${due.length} invoice${due.length === 1 ? "" : "s"} unpaid`, due.length > 0);
        } else {
            show("fees", "—", "Could not load");
        }

        if (consults.status === "fulfilled") {
            const d = consults.value;
            const now = Date.now() / 1000;
            const next = (d.bookings || []).find(b => b.start + b.minutes * 60 >= now);
            const nextText = next
                ? "Next: " + new Date(next.start * 1000).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", hour: "2-digit", minute: "2-digit" }) + " · " + next.name
                : `${(d.bookings || []).length} in next 7 days`;
            show("consults", d.today, nextText, d.today > 0);
        } else {
            show("consults", "—", "Could not load");
        }

        const failed = [clients, cases, invoices, consults].filter(r => r.status === "rejected");
        failed.forEach(r => console.error("Dashboard summary:", r.reason?.code || r.reason?.name || "Error"));

        const updated = document.getElementById("summaryUpdated");
        if (updated) {
            updated.textContent = "Updated " + new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
        }
    } catch (error) {
        console.error("Dashboard summary:", error?.code || error?.name || "Error");
        document.querySelector(".mnm-summary")?.remove();
    } finally {
        loading = false;
        if (refresh) refresh.disabled = false;
    }
}

/* Start only once the dashboard has verified the session and
   revealed #protectedContent. */
function start() {
    const content = document.getElementById("protectedContent");
    if (!content) return;

    const go = () => {
        if (!content.hidden && mount()) {
            observer.disconnect();
            load();
        }
    };

    const observer = new MutationObserver(go);
    observer.observe(content, { attributes: true, attributeFilter: ["hidden"] });
    go();
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
} else {
    start();
}

auth.onAuthStateChanged(user => {
    if (!user) document.querySelector(".mnm-summary")?.remove();
});
