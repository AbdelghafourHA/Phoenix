import type { CompanyInfo, LegalTexts } from "./types";

export function legalEn(c: CompanyInfo): LegalTexts {
  return {
    terms: {
      title: "Terms of Use",
      intro:
        "These terms govern your use of the Phoenix Mall website and the purchases you make through it. Please read them before creating an account or placing an order.",
      sections: [
        {
          title: "Who we are",
          body: [
            'Phoenix Mall (the "Platform") is an online marketplace that brings independent sellers and customers together in Algeria. The Platform is operated by:',
            [
              `Company: ${c.legalName}`,
              `Trade register (RC) no.: ${c.registerNumber}`,
              `Tax identification (NIF) no.: ${c.taxId}`,
              `Address: ${c.address}`,
              `Email: ${c.email}`,
              `Phone: ${c.phone}`,
            ],
          ],
        },
        {
          title: "Acceptance of these terms",
          body: [
            "By browsing the Platform, creating an account or placing an order, you accept these terms, together with our Privacy Policy, Returns and Delivery pages. If you do not agree, please do not use the Platform.",
          ],
        },
        {
          title: "The role of the Platform and of sellers",
          body: [
            "The products on the Platform are offered by independent sellers, each with its own store page. When you place an order, you buy from the seller or sellers concerned. Phoenix Mall provides the website, order handling, notifications and customer support.",
            "Each seller is responsible for the accuracy of its listings (description, price, availability) and for the products matching what was described. We may remove a listing or suspend a seller that breaks the rules.",
          ],
        },
        {
          title: "Your account",
          body: [
            [
              "Give accurate information when you register and keep it up to date.",
              "Confirm your email address using the link we send you.",
              "Keep your password secret and tell us immediately if you think someone else is using your account.",
              "You are responsible for everything done through your account.",
            ],
            "We may disable an account that breaks these terms or is used for fraud or abuse.",
          ],
        },
        {
          title: "Orders and how a purchase is formed",
          body: [
            "Placing an order is an offer to buy the products in your cart at the prices shown. An order with several sellers is split into one part per seller. Each seller confirms and prepares its own part, and the order moves through the statuses Pending, Confirmed, Shipped and Delivered. You are notified of each change in your account and by email.",
            "The sale of each part is concluded when its seller confirms it. A seller may cancel its part, and we will tell you, if the product is unavailable, if there is an obvious error in the price or description, or if you cannot be reached.",
          ],
        },
        {
          title: "Prices and payment",
          body: [
            "Prices are in Algerian dinars (DA) and are set by the sellers. The delivery fee is shown at checkout before you confirm, and there is one delivery fee per order, however many sellers it includes.",
            "For now, payment is cash on delivery only: you pay the total to the delivery person when you receive your order. If we add other payment methods, such as Edahabia or CIB cards, these terms will be updated.",
          ],
        },
        {
          title: "Delivery, cancellation and returns",
          body: [
            "Delivery is described on the Delivery page. Cancelling an order and returning a product are described on the Returns page. Nothing in these terms limits the rights the law gives you as a consumer.",
          ],
        },
        {
          title: "Rules of use",
          body: [
            "You agree not to:",
            [
              "give false information or place fake orders;",
              "repeatedly place orders you do not intend to receive;",
              "try to access other people's accounts, or disturb or overload the Platform;",
              "copy or collect content from the Platform by automated means;",
              "use the Platform for anything unlawful.",
            ],
          ],
        },
        {
          title: "Rules for sellers",
          body: [
            "Sellers on the Platform must:",
            [
              "be legally entitled to trade;",
              "list only lawful products, with accurate descriptions, prices and stock;",
              "process orders promptly and keep order statuses truthful;",
              "use customers' details only to prepare and deliver the order;",
              "respect consumer law, including returns and the legal right of withdrawal.",
            ],
          ],
        },
        {
          title: "Intellectual property",
          body: [
            "The Platform's design, logo and software belong to Phoenix Mall or its licensors. Sellers keep the rights to their own content and allow us to display it on the Platform. You may not copy or reuse it without permission.",
          ],
        },
        {
          title: "Liability",
          body: [
            "We work to keep the Platform available and accurate, but we cannot guarantee that it will never be interrupted or free of errors. To the extent the law allows, we are not responsible for losses caused by a seller's products or conduct beyond our own role as operator of the Platform. Nothing here limits any liability that cannot be excluded by law.",
          ],
        },
        {
          title: "Changes to these terms",
          body: [
            "We may update these terms. The date at the top of the page shows the latest version. Orders already placed remain subject to the terms in force when they were placed.",
          ],
        },
        {
          title: "Governing law and disputes",
          body: [
            "These terms are governed by Algerian law. If you have a problem, please contact us first and we will try to solve it. If we cannot, the competent Algerian courts have jurisdiction. You may also contact the consumer protection authorities.",
          ],
        },
        {
          title: "Contact",
          body: [
            `Email: ${c.email} — Phone: ${c.phone} — Address: ${c.address}`,
          ],
        },
      ],
    },

    privacy: {
      title: "Privacy Policy",
      intro:
        "This policy explains what personal data Phoenix Mall collects, why, who can see it and what your rights are under Algerian Law No. 18-07 on the protection of individuals in the processing of personal data.",
      sections: [
        {
          title: "Who is responsible for your data",
          body: [
            `${c.legalName} (RC ${c.registerNumber}, NIF ${c.taxId}), ${c.address}, operates Phoenix Mall and is responsible for the processing of your personal data. Contact: ${c.email}.`,
          ],
        },
        {
          title: "Data we collect",
          body: [
            [
              "Account: your name, email address and password. The password is stored only as a one-way hash and can never be read, even by us. We also record whether your email is confirmed.",
              "Orders: your name, phone number, wilaya, commune, delivery address, optional delivery note, the products ordered, amounts and order history.",
              "Technical data: your IP address and device information in security logs (for example failed sign-in attempts), and the session cookie that keeps you signed in.",
              "Messages you send to our support.",
            ],
          ],
        },
        {
          title: "Why we use it",
          body: [
            [
              "to create and manage your account and keep it secure;",
              "to process, deliver and follow up your orders;",
              "to send you account emails (email confirmation, password reset) and order notifications, in the Platform and by email;",
              "to prevent fraud and abuse and to protect the Platform;",
              "to meet our legal, accounting and tax obligations.",
            ],
            "We rely on your consent, on the need to perform your order, and on our legal obligations. We do not use your data for advertising and we never sell it.",
          ],
        },
        {
          title: "Who receives your data",
          body: [
            [
              "Sellers: only the delivery details of the order (name, phone, address, note) and the products concerned, and only for their own part of the order. A seller no longer sees your details once it cancels its part.",
              "Delivery services, when needed to deliver your order.",
              "Technical providers that host the Platform, store data and images, and send emails for us. They act on our instructions.",
              "Public authorities, when the law requires it.",
            ],
          ],
        },
        {
          title: "Transfers outside Algeria",
          body: [
            "Some of our technical providers operate servers outside Algeria. Any transfer of personal data is made under the conditions set by Law No. 18-07.",
          ],
        },
        {
          title: "Cookies",
          body: [
            "We use only the cookies the Platform needs to work: the session cookie that keeps you signed in (secure and not readable by scripts) and your language choice. We currently use no advertising or third-party tracking cookies. If this changes, we will update this page. If you delete these cookies, you will simply be signed out.",
          ],
        },
        {
          title: "How long we keep it",
          body: [
            "Your account data is kept while your account is active. Order data is kept as long as needed to handle the order, any claim, and our legal accounting duties. Sign-in sessions end after 7 days without activity and at most 30 days after sign-in. You can ask us to delete your account; we may keep the data the law requires us to keep.",
          ],
        },
        {
          title: "How we protect it",
          body: [
            "We use encrypted connections (HTTPS), store passwords only as hashes, limit sign-in attempts, and let you sign out of all your devices. No system is completely secure, but we work to protect your data.",
          ],
        },
        {
          title: "Your rights",
          body: [
            "Under Law No. 18-07 you have the right to be informed about how your data is used, to access it, to have it corrected, to object to its use for legitimate reasons, and to withdraw your consent. To use these rights, write to us at the email below. You may also complain to the National Authority for the Protection of Personal Data (ANPDP).",
          ],
        },
        {
          title: "Children",
          body: [
            "The Platform is not intended for children. A minor should use it only with the knowledge and supervision of a parent or legal guardian.",
          ],
        },
        {
          title: "Changes to this policy",
          body: [
            "We may update this policy. The date at the top of the page shows the latest version.",
          ],
        },
        {
          title: "Contact",
          body: [
            `Email: ${c.email} — Phone: ${c.phone} — Address: ${c.address}`,
          ],
        },
      ],
    },

    returns: {
      title: "Returns and Refunds",
      intro:
        "How to cancel an order, return a product and get your money back.",
      sections: [
        {
          title: "Cancel an order",
          body: [
            "You can cancel an order yourself from the My Orders page of your account while it is still pending, meaning no seller has confirmed it yet. It is free and the stock is released automatically.",
            "Once an order is confirmed or shipped, contact our support. With cash on delivery you may also refuse the package when it arrives, and you pay nothing. Please do this only for a good reason: repeated refusals may lead to restrictions on your account.",
          ],
        },
        {
          title: "Your legal right of withdrawal",
          body: [
            "Algerian law (the e-commerce Law No. 18-05 and the consumer protection Law No. 09-03, as amended) gives consumers a right to withdraw from a purchase under set conditions. Nothing on this page limits that right.",
          ],
        },
        {
          title: "Our return policy",
          body: [
            `You can ask to return a product within ${c.returnDays} days of receiving it, if:`,
            [
              "it is unused and in its original condition and packaging, with all accessories;",
              "you have your order number.",
            ],
            "Unless the law says otherwise, some products cannot be returned: hygiene or health items once opened, perishable goods, and made-to-order or personalised items, unless they are defective.",
          ],
        },
        {
          title: "Damaged, defective or wrong product",
          body: [
            "Check your package when you receive it. If a product is damaged, defective, incomplete or different from what you ordered, tell us as soon as possible, within the return period above, with your order number and photos. We or the seller will replace it or refund you, and the return costs you nothing.",
          ],
        },
        {
          title: "How to ask for a return",
          body: [
            [
              `Contact us at ${c.email} or ${c.phone} with your order number and the reason.`,
              "We reply and tell you how and where to send the product. Please do not send it before this.",
              "Once we receive and check the product, we start your refund.",
            ],
            "For a return that is not caused by a defect or an error, we confirm the practical arrangements, including any return shipping cost the law allows, before you send anything.",
          ],
        },
        {
          title: "Refunds",
          body: [
            `After we receive and check the returned product, you are refunded the price of the product within ${c.refundDays} days. As payment is made in cash on delivery, the refund is made by bank transfer, postal account (CCP) or another way agreed with you. The delivery fee is also refunded when the return is due to a defect or an error, or when the order was cancelled before delivery.`,
            "If we later add online payment, refunds will go back to the same card or account.",
          ],
        },
        {
          title: "Questions",
          body: [`Email: ${c.email} — Phone: ${c.phone}`],
        },
      ],
    },

    delivery: {
      title: "Delivery",
      intro:
        "Where we deliver, how much it costs, how long it takes and what to do when your order arrives.",
      sections: [
        {
          title: "Where we deliver",
          body: [
            "We deliver to the wilayas that are currently available. At checkout you choose your wilaya and commune. If your wilaya is not available, the order cannot be placed.",
          ],
        },
        {
          title: "Delivery options and fees",
          body: [
            "You can choose delivery to a delivery office or to your home. The fee depends on your wilaya and on the option you choose. It is shown at checkout before you confirm.",
            "There is one delivery fee per order, even if your order includes products from several sellers. If the fee changes while you are checking out, you are asked to review the new total before confirming.",
          ],
        },
        {
          title: "Delivery times",
          body: [
            `The usual delivery time is ${c.deliveryMinDays} to ${c.deliveryMaxDays} working days after the seller confirms your order. This is an estimate: it depends on your wilaya, the time the seller needs to prepare the order and the delivery service. Products from different sellers can arrive separately.`,
            "If an order is significantly delayed, we will tell you.",
          ],
        },
        {
          title: "Following your order",
          body: [
            "Your order moves through these statuses: Pending, Confirmed, Shipped, Delivered (or Cancelled). You see them in your account and receive a notification at each change, in the Platform and by email to your confirmed address.",
          ],
        },
        {
          title: "Payment on delivery",
          body: [
            "Payment is in cash on delivery, in Algerian dinars. You pay the total (products plus delivery fee) to the delivery person when you receive your order. Please have the amount ready.",
          ],
        },
        {
          title: "When your order arrives",
          body: [
            "Check the package before accepting it. You may be asked to confirm that you received the order. If the package is clearly damaged, you can refuse it and contact us. For any other problem, follow the Returns page.",
          ],
        },
        {
          title: "If we cannot reach you",
          body: [
            "Please enter a correct phone number and address, and keep your phone on: the delivery service may call you. If delivery fails after several attempts, the order may be cancelled and the products put back in stock. Repeated failed deliveries may lead to restrictions on your account.",
          ],
        },
        {
          title: "Contact",
          body: [`Email: ${c.email} — Phone: ${c.phone}`],
        },
      ],
    },
  };
}
