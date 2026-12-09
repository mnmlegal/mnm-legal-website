# Shop Now: E-Book की बिक्री (Instamojo / Cosmofeed)

Website पर shop page (`shop.html`) तैयार है। Payment और PDF भेजने का काम Instamojo या Cosmofeed करेगा। ग्राहक **Buy Now** दबाकर वहाँ pay करेगा, और PDF अपने आप उसके email या download page पर पहुँच जाएगी। इसके लिए Firebase upgrade या कोई card नहीं चाहिए।

## एक बार की setup

### 1. Platform पर account बनाएँ
Instamojo (instamojo.com) या Cosmofeed (cosmofeed.com) में से कोई एक चुनें, account बनाएँ और KYC व bank details पूरी करें।

### 2. किताब को Digital Product के रूप में जोड़ें
- **Name:** Beyond the Black Coat (E-Book)
- **Price:** ₹250 (चाहें तो ₹499 को original price दिखाएँ)
- **File:** `Beyond_the_Black_Coat_Digital_Edition 2.pdf` upload करें
- **Cover:** `images/book-cover.jpg`
- Product publish करें और उसका **link copy करें**

### 3. Link website में डालें
`shop.html` में यह line ढूँढें:
```html
data-buy-url="">
```
Quotes के बीच product link डालें, जैसे:
```html
data-buy-url="https://www.instamojo.com/@mnmlegal/l/xxxx/">
```
फिर commit करके GitHub पर push करें। Vercel 1-2 मिनट में website update कर देगा, और बटन "Coming Soon" से **"Buy Now"** बन जाएगा।

### 4. Test करें
mnmlegals.com/shop.html खोलें → **Buy Now** → platform का page खुलना चाहिए। चाहें तो खुद खरीदकर देखें कि PDF पहुँचती है।

## बाद में बदलाव
- **Price बदलना:** platform पर product की price बदलें, और `shop.html` में दिखने वाली price भी।
- **बिक्री देखना:** Instamojo या Cosmofeed के dashboard में।

## Firebase + Razorpay वाला तरीका (भविष्य के लिए)
`functions/` folder में Razorpay checkout और सुरक्षित download का पूरा code रखा है। अगर कभी Firebase को Blaze plan पर ले जाएँ, तो उस तरीके पर लौटा जा सकता है। Browser वाला उसका हिस्सा git history में commit `b19fc0d` में है।
