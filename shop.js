/* =========================================================
   MNM LEGAL ASSOCIATES — SHOP

   Each book card carries data-buy-url: the product page on
   Instamojo / Cosmofeed. That platform takes the payment and
   delivers the PDF to the buyer automatically.

   data-buy-url empty  -> button shows "Coming Soon" (disabled)
   data-buy-url filled -> button shows "Buy Now" and opens it
   ========================================================= */

(function () {

    "use strict";

    document.querySelectorAll("[data-buy-url]").forEach((card) => {

        const url = (card.dataset.buyUrl || "").trim();
        const button = card.querySelector("[data-buy]");

        if (!button || !/^https:\/\//.test(url)) {
            return;
        }

        button.disabled = false;
        button.innerHTML =
            '<i class="fa-solid fa-cart-shopping" aria-hidden="true"></i> Buy Now';

        button.addEventListener("click", () => {
            window.location.href = url;
        });
    });

})();
