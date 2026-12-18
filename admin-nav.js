/* =========================================================
   MNM LEGAL ASSOCIATES
   SHARED MODULE NAVIGATION (staff portal)

   Adds one module menu under the page header of every
   practice-management module, so staff can move between
   Clients, Cases, Calendar, Documents, Invoices and Finance
   without returning to the dashboard.

   Links only: access to each module is still enforced by
   auth.js on the module page itself.
   ========================================================= */

(function () {

    "use strict";

    const MODULES = [
        { href: "/dashboard.html", label: "Dashboard", icon: "fa-gauge-high" },
        { href: "/clients.html", label: "Clients", icon: "fa-users" },
        { href: "/cases.html", label: "Cases", icon: "fa-briefcase" },
        { href: "/calendar.html", label: "Calendar", icon: "fa-calendar-days" },
        { href: "/consultations.html", label: "Bookings", icon: "fa-video" },
        { href: "/documents.html", label: "Documents", icon: "fa-folder-open" },
        { href: "/invoice.html", label: "Invoices", icon: "fa-file-invoice" },
        { href: "/finance.html", label: "Finance", icon: "fa-indian-rupee-sign" }
    ];

    const STYLE = `
.mnm-module-nav {
    background: #101d30;
    border-top: 1px solid rgba(195, 161, 107, 0.25);
    border-bottom: 3px solid #c3a16b;
}
.mnm-module-nav ul {
    display: flex;
    gap: 4px;
    margin: 0;
    padding: 0 3%;
    list-style: none;
    overflow-x: auto;
    scrollbar-width: none;
}
.mnm-module-nav ul::-webkit-scrollbar { display: none; }
.mnm-module-nav a {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 12px 16px;
    color: #d7dde6;
    font: 600 14px "DM Sans", Arial, sans-serif;
    text-decoration: none;
    white-space: nowrap;
    border-bottom: 3px solid transparent;
    margin-bottom: -3px;
}
.mnm-module-nav a i { color: #c3a16b; }
.mnm-module-nav a:hover { color: #ffffff; background: rgba(255, 255, 255, 0.05); }
.mnm-module-nav a:focus-visible { outline: 2px solid #c3a16b; outline-offset: -2px; }
.mnm-module-nav a[aria-current="page"] {
    color: #ffffff;
    border-bottom-color: #ffffff;
}
@media print { .mnm-module-nav { display: none !important; } }
`;

    function build() {
        const header = document.querySelector("header.app-header");

        if (!header || document.querySelector(".mnm-module-nav")) {
            return;
        }

        const style = document.createElement("style");
        style.textContent = STYLE;
        document.head.appendChild(style);

        const nav = document.createElement("nav");
        nav.className = "mnm-module-nav no-print";
        nav.setAttribute("aria-label", "Practice management modules");

        const list = document.createElement("ul");
        const here = window.location.pathname.replace(/\/$/, "/dashboard.html");

        MODULES.forEach(module => {
            const item = document.createElement("li");
            const link = document.createElement("a");

            link.href = module.href;

            const icon = document.createElement("i");
            icon.className = `fa-solid ${module.icon}`;
            icon.setAttribute("aria-hidden", "true");

            link.append(icon, document.createTextNode(module.label));

            if (here === module.href) {
                link.setAttribute("aria-current", "page");
            }

            item.appendChild(link);
            list.appendChild(item);
        });

        nav.appendChild(list);
        header.insertAdjacentElement("afterend", nav);

        // Keep the active module visible on narrow screens.
        list.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest", inline: "center" });
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", build);
    } else {
        build();
    }

})();
