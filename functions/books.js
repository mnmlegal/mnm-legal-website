/* =========================================================
   MNM LEGAL ASSOCIATES — SHOP CATALOGUE (SERVER SIDE)

   This is the ONLY place the price is trusted from.
   The price shown on shop.html is for display only;
   Razorpay always charges the amount written here.

   pricePaise : price in paise (₹1 = 100 paise). ₹299 = 29900
   storagePath: where the PDF is uploaded in Firebase Storage.
                Keep this folder PRIVATE (no public read rule).
   ========================================================= */

const BOOKS = Object.freeze({

    "beyond-the-black-coat": {
        id: "beyond-the-black-coat",
        title: "Beyond the Black Coat (E-Book)",
        pricePaise: 25000,                    // ₹250 (50% off ₹499)
        storagePath: "books/beyond-the-black-coat.pdf",
        downloadFileName: "Beyond-the-Black-Coat.pdf"
    }

});

module.exports = { BOOKS };
