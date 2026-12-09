# Shop Now: E-Book की बिक्री (Razorpay + Firebase) की setup

यह setup एक बार करनी है। इसके बाद खरीदार shop.html पर **Buy Now** दबाएगा, Razorpay से pay करेगा, और PDF तुरंत download कर लेगा।

## यह कैसे काम करता है

1. खरीदार अपना नाम, email और mobile डालता है। `createBookOrder` function Razorpay order बनाता है। Price सिर्फ़ `functions/books.js` से आता है, इसलिए browser में कोई उसे बदल नहीं सकता।
2. Razorpay Checkout में payment होता है (UPI, card या net banking)।
3. `verifyBookPayment` function Razorpay का signature जाँचता है और Razorpay से confirm करता है कि पूरी रकम मिल गई है।
4. उसके बाद खरीदार को एक private download link मिलता है। यह **7 दिन** चलता है और इससे **5 बार** download हो सकता है।
5. PDF Firebase Storage में private रहती है। उसकी कोई public URL नहीं होती।
6. अगर खरीदार ने tab बंद कर दिया, तो वह **"Already paid?"** में payment ID (`pay_...`) और email डालकर नया link ले सकता है।
7. हर बिक्री Firestore के `bookOrders` collection में दर्ज होती है।

## Setup के steps

### 1. किताब की जानकारी (भरी जा चुकी है)
- किताब: **Beyond the Black Coat**, लेखक Adv. Aman Mishra और co-author Adv. Sonali Pandey।
- Price: ₹499 पर 50% off, यानी खरीदार ₹250 देगा। Charge होने वाली रकम `functions/books.js` में `pricePaise: 25000` है।
- Cover: `images/book-cover.jpg`। इसे full-wrap cover से front हिस्सा काटकर बनाया गया है।

### 2. Firebase को Blaze plan पर लाएँ
Firebase Console → mnm-legal-associates → Upgrade → **Blaze**। Cloud Functions के लिए यह ज़रूरी है। इतने कम use पर बिल लगभग ₹0 आएगा। Safety के लिए ₹100 का budget alert लगा दें।

### 3. PDF upload करें
Firebase Console → **Storage** खोलें। अगर Storage अभी शुरू नहीं है तो पहले **Get started** करें। फिर `books` नाम का folder बनाकर उसमें PDF को **`beyond-the-black-coat.pdf`** नाम से upload करें (path: `books/beyond-the-black-coat.pdf`)। आपकी file `Beyond_the_Black_Coat_Digital_Edition 2.pdf` है, upload से पहले उसका नाम बदल दें।

**Storage Rules** में `books/` के लिए कोई public read नहीं होना चाहिए। यह rule सही है:
```
match /books/{file} { allow read, write: if false; }
```

### 4. Firestore Rules जाँचें
Console → Firestore → Rules में यह पक्का करें कि `bookOrders` और `bookDownloads` कोई बाहरी व्यक्ति न पढ़ सके:
```
match /bookOrders/{id}    { allow read: if request.auth != null; allow write: if false; }
match /bookDownloads/{id} { allow read, write: if false; }
```
(Functions इन rules से प्रभावित नहीं होते।)

### 5. Razorpay की keys
Razorpay Dashboard → Account & Settings → **API Keys** → Generate **Live** Key। इससे `rzp_live_...` Key ID और Key Secret मिलेंगे।

### 6. Functions deploy करें (Terminal में)
```bash
npm install -g firebase-tools
firebase login
cd ~/Desktop/mnm-legal-website
firebase functions:secrets:set RAZORPAY_KEY_ID
firebase functions:secrets:set RAZORPAY_KEY_SECRET
cd functions && npm install && cd ..
firebase deploy --only functions:shop
```
Secrets पूछे जाने पर keys खुद paste करें। Keys किसी file में या GitHub पर कभी न डालें।

### 7. Website को GitHub पर push करें
`shop.html`, `shop.js`, nav में बदलाव, `sitemap.xml` और `functions/` push करें। Website live होने पर `https://mnmlegals.com/shop.html` खुलना चाहिए।

### 8. एक असली test करें
पहले `pricePaise: 100` (₹1) रखकर deploy करें, खुद खरीदकर download जाँचें, और फिर Razorpay Dashboard से वह payment refund कर दें। उसके बाद असली price डालकर दोबारा deploy करें।

## बाद में बदलाव
- **Price बदलना:** `functions/books.js` और `shop.html` दोनों में बदलें, फिर `firebase deploy --only functions:shop` चलाएँ।
- **दूसरी किताब जोड़ना:** `books.js` में नई entry (जैसे `"book-2"`) जोड़ें, `shop.html` में दूसरा `<article class="book-card" data-book-id="book-2">` बनाएँ, और PDF `storagePath` वाली जगह upload करें।
- **बिक्री देखना:** Firestore → `bookOrders` (status `paid`), या Razorpay Dashboard → Payments।
