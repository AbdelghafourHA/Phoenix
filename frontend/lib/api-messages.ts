// Turns the backend's English messages into the language the person reads:
// the dashboards (/admin, /seller) are always Arabic, the store follows its locale.
type Lang = "ar" | "fr" | "en";

const LOCALES = ["ar", "fr", "en"];

const getLang = (): Lang => {
  if (typeof window === "undefined") return "ar";
  const [, first, second] = window.location.pathname.split("/");
  const hasLocale = LOCALES.includes(first);
  const section = hasLocale ? second : first;
  if (section === "admin" || section === "seller") return "ar";
  return (hasLocale ? first : "ar") as Lang;
};

const SESSION_EXPIRED = {
  ar: "انتهت جلستك. سجّل الدخول من جديد.",
  fr: "Votre session a expiré. Reconnectez-vous.",
  en: "Your session has expired. Please log in again.",
};

// Used when a message is not in the dictionary: chosen by the kind of error
const FALLBACK = {
  network: {
    ar: "تعذّر الاتصال بالخادم. تحقق من اتصالك بالإنترنت.",
    fr: "Impossible de joindre le serveur. Vérifiez votre connexion.",
    en: "Cannot reach the server. Please check your connection.",
  },
  auth: SESSION_EXPIRED,
  forbidden: {
    ar: "ليست لديك صلاحية لتنفيذ هذا الإجراء.",
    fr: "Vous n’avez pas la permission d’effectuer cette action.",
    en: "You do not have permission to do this.",
  },
  notFound: {
    ar: "العنصر المطلوب غير موجود.",
    fr: "L’élément demandé est introuvable.",
    en: "The requested item was not found.",
  },
  conflict: {
    ar: "تعذّر تنفيذ العملية بسبب تعارض في البيانات. حدّث الصفحة وحاول مجدداً.",
    fr: "Opération impossible à cause d’un conflit de données. Actualisez la page et réessayez.",
    en: "This could not be done because of a data conflict. Refresh the page and try again.",
  },
  tooLarge: {
    ar: "حجم الملف أو الطلب كبير جداً.",
    fr: "Le fichier ou la requête est trop volumineux.",
    en: "The file or request is too large.",
  },
  tooMany: {
    ar: "طلبات كثيرة جداً. حاول مرة أخرى بعد قليل.",
    fr: "Trop de requêtes. Réessayez dans un instant.",
    en: "Too many requests. Please try again shortly.",
  },
  server: {
    ar: "حدث خطأ في الخادم. حاول مرة أخرى لاحقاً.",
    fr: "Une erreur serveur est survenue. Réessayez plus tard.",
    en: "A server error occurred. Please try again later.",
  },
  invalid: {
    ar: "البيانات المدخلة غير صالحة. راجع الحقول وحاول مجدداً.",
    fr: "Les données saisies sont invalides. Vérifiez les champs et réessayez.",
    en: "The data you entered is not valid. Check the fields and try again.",
  },
};

const fallbackFor = (status: number, lang: Lang): string => {
  const key =
    status === 0
      ? "network"
      : status === 401
      ? "auth"
      : status === 403
      ? "forbidden"
      : status === 404
      ? "notFound"
      : status === 409
      ? "conflict"
      : status === 413
      ? "tooLarge"
      : status === 429
      ? "tooMany"
      : status >= 500
      ? "server"
      : "invalid";
  return FALLBACK[key][lang];
};

// Dashboard (Arabic only)
const EXACT_AR: Record<string, string> = {
  // Accounts
  "Current password is incorrect": "كلمة المرور الحالية غير صحيحة",
  "Email already in use": "هذا البريد الإلكتروني مستخدم بالفعل",
  "Email is already registered": "هذا البريد الإلكتروني مسجّل مسبقاً",
  "Invalid email or password": "البريد الإلكتروني أو كلمة المرور غير صحيحة",
  "Password must be at least 8 characters":
    "يجب أن تتكون كلمة المرور من 8 أحرف على الأقل",
  "Password is too long": "كلمة المرور طويلة جداً (64 حرفاً كحد أقصى)",
  "This password is too common. Choose a less predictable one":
    "كلمة المرور هذه شائعة جداً. اختر كلمة مرور يصعب تخمينها",
  "Password must not be your email":
    "يجب ألا تكون كلمة المرور هي بريدك الإلكتروني",
  "Password must not be your name": "يجب ألا تكون كلمة المرور هي اسمك",
  "Invalid or expired link": "الرابط غير صالح أو انتهت صلاحيته",
  "Email verified successfully": "تم تأكيد البريد الإلكتروني",
  "Could not send the email. Please try again later":
    "تعذّر إرسال البريد الإلكتروني. حاول مرة أخرى لاحقاً",
  "Too many login attempts, please try again in 15 minutes":
    "محاولات تسجيل دخول كثيرة. حاول مرة أخرى بعد 15 دقيقة",
  "Too many attempts, please try again in 15 minutes":
    "محاولات كثيرة. حاول مرة أخرى بعد 15 دقيقة",
  "Too many attempts, please try again later":
    "محاولات كثيرة. حاول مرة أخرى لاحقاً",
  "Too many accounts created, please try again later":
    "تم إنشاء حسابات كثيرة. حاول مرة أخرى لاحقاً",
  "Too many emails requested, please try again later":
    "طلبت رسائل كثيرة. حاول مرة أخرى لاحقاً",
  "Request blocked: it did not come from our website":
    "تم حظر الطلب لأنه لم يأتِ من موقعنا",
  "Customer not found": "الزبون غير موجود",
  "Seller not found": "البائع غير موجود",
  "User not found": "الحساب غير موجود",
  "User no longer exists": "الحساب غير موجود",
  "Duplicate customer IDs are not allowed": "تم تحديد عناصر مكررة",
  "Duplicate seller IDs are not allowed": "تم تحديد عناصر مكررة",
  "Duplicate product IDs are not allowed": "تم تحديد عناصر مكررة",
  "One or more customer IDs are invalid": "بعض العناصر المحددة غير صالحة",
  "One or more seller IDs are invalid": "بعض العناصر المحددة غير صالحة",
  "One or more product IDs are invalid": "بعض العناصر المحددة غير صالحة",
  "Please select at least one customer": "اختر زبوناً واحداً على الأقل",
  "Please select at least one seller": "اختر بائعاً واحداً على الأقل",
  "Please select at least one product": "اختر منتجاً واحداً على الأقل",
  "Some customers were not found": "بعض الزبائن المحددين غير موجودين",
  "Some sellers were not found": "بعض البائعين المحددين غير موجودين",
  "Some of the selected customers have orders and cannot be deleted. Disable them instead.":
    "بعض الزبائن المحددين لديهم طلبات ولا يمكن حذفهم. عطّل حساباتهم بدلاً من ذلك.",
  "Some of the selected sellers have orders and cannot be deleted. Disable them instead.":
    "بعض البائعين المحددين لديهم طلبات ولا يمكن حذفهم. عطّل حساباتهم بدلاً من ذلك.",
  "This customer has orders and cannot be deleted. Disable the account instead.":
    "هذا الزبون لديه طلبات ولا يمكن حذفه. عطّل حسابه بدلاً من ذلك.",
  "This seller has orders and cannot be deleted. Disable the account instead.":
    "هذا البائع لديه طلبات ولا يمكن حذفه. عطّل حسابه بدلاً من ذلك.",
  "The logo must be an image uploaded from your dashboard":
    "يجب أن يكون الشعار صورة مرفوعة من لوحة التحكم الخاصة بك",
  "This account has been disabled. Please contact support.":
    "تم تعطيل هذا الحساب. يرجى التواصل مع الدعم.",
  "You can delete up to 100 customers at once":
    "يمكنك حذف 100 زبون كحد أقصى في المرة الواحدة",
  "You can delete up to 100 sellers at once":
    "يمكنك حذف 100 بائع كحد أقصى في المرة الواحدة",
  "You can delete up to 100 products at once":
    "يمكنك حذف 100 منتج كحد أقصى في المرة الواحدة",
  "You can update up to 100 products at once":
    "يمكنك تعديل 100 منتج كحد أقصى في المرة الواحدة",
  "You cannot delete your own account": "لا يمكنك حذف حسابك الخاص",

  // Session and permissions
  "Not authorized, no token provided": SESSION_EXPIRED.ar,
  "Not authorized, token expired": SESSION_EXPIRED.ar,
  "Not authorized, token failed": SESSION_EXPIRED.ar,
  "Not authorized, user no longer exists": SESSION_EXPIRED.ar,
  "You do not have permission to perform this action":
    "ليست لديك صلاحية لتنفيذ هذا الإجراء",
  "Your account has been disabled": "تم تعطيل حسابك",

  // Categories
  "A category cannot be its own parent": "لا يمكن أن يكون التصنيف أباً لنفسه",
  "A category with this slug already exists":
    "يوجد تصنيف بنفس الرابط المختصر بالفعل",
  "Category not found": "التصنيف غير موجود",
  "Parent category not found": "التصنيف الأب غير موجود",
  "Invalid category ID": "معرّف التصنيف غير صالح",
  "Could not build a slug from the English name, please type one":
    "تعذّر إنشاء الرابط المختصر من الاسم الإنجليزي، اكتبه يدوياً",
  "Delete or move its sub-categories first":
    "احذف التصنيفات الفرعية أو انقلها أولاً",
  "Only 2 levels are allowed: choose a main category as the parent":
    "مستويان فقط مسموحان: اختر تصنيفاً رئيسياً كأب",
  "This category has sub-categories, so it cannot become a sub-category":
    "هذا التصنيف يحتوي على تصنيفات فرعية، لذلك لا يمكن أن يصبح فرعياً",
  "This category still has products. Hide it instead, or move its products first":
    "هذا التصنيف ما زال يحتوي على منتجات. أخفِه بدلاً من حذفه أو انقل منتجاته أولاً",

  // Orders
  "A valid sellerGroupId is required": "معرّف الشحنة غير صالح",
  "Conflicting prices for the same checkout item": "أسعار متضاربة لنفس المنتج",
  "Customers can only cancel orders": "يمكن للزبائن إلغاء الطلبات فقط",
  "Delivery fee changed. Please review your checkout total.":
    "تغيّر سعر التوصيل. راجع المجموع الكلي.",
  "Invalid COD payment": "طريقة الدفع غير صالحة",
  "Invalid checkout key": "مفتاح الطلب غير صالح",
  "Invalid from date": "تاريخ البداية غير صالح",
  "Invalid to date": "تاريخ النهاية غير صالح",
  "Invalid order number": "رقم الطلب غير صالح",
  "Invalid sellerId": "معرّف البائع غير صالح",
  "Invalid status": "الحالة غير صالحة",
  "Invalid wilaya": "الولاية غير صالحة",
  "Order already created": "تم إنشاء الطلب مسبقاً",
  "Order not found": "الطلب غير موجود",
  "Payment can only be collected after delivery":
    "لا يمكن تحصيل المبلغ إلا بعد التسليم",
  "Seller group not found": "الشحنة غير موجودة",
  "The commune does not belong to the selected wilaya":
    "البلدية لا تتبع الولاية المختارة",
  "This checkout key was already used for different order details.":
    "تم استخدام مفتاح الطلب هذا مع بيانات مختلفة.",
  "This order can no longer be cancelled by the customer":
    "لا يمكن للزبون إلغاء هذا الطلب بعد الآن",

  // Products
  "A price cannot be lower than the product's fixed discount. Remove or lower the discount first.":
    "لا يمكن أن يكون السعر أقل من الخصم الثابت للمنتج. احذف الخصم أو خفّضه أولاً.",
  "Discount end date must be after its start date":
    "يجب أن يكون تاريخ انتهاء الخصم بعد تاريخ بدايته",
  "Discount end date must be in the future":
    "يجب أن يكون تاريخ انتهاء الخصم في المستقبل",
  "Invalid discount dates": "تواريخ الخصم غير صالحة",
  "Invalid discount details": "تفاصيل الخصم غير صالحة",
  "Invalid product selection (1–100 products)": "اختر من 1 إلى 100 منتج",
  "No matching products were found": "لم يتم العثور على منتجات مطابقة",
  "Product not found": "المنتج غير موجود",
  "Provide exactly one of: productIds, categoryId or all":
    "حدّد منتجات أو تصنيفاً أو الكل (خياراً واحداً فقط)",
  "Some products were not found or have been deleted":
    "بعض المنتجات غير موجودة أو تم حذفها",
  "Some products were not found, are not yours, or were already deleted":
    "بعض المنتجات غير موجودة أو ليست لك أو تم حذفها",
  "The fixed discount must be lower than every affected product and variant price":
    "يجب أن يكون الخصم الثابت أقل من سعر كل منتج ونسخة متأثرة",
  "Unauthorized: You can only delete your own products":
    "يمكنك حذف منتجاتك فقط",
  "Unauthorized: You can only edit your own products":
    "يمكنك تعديل منتجاتك فقط",
  "You can only update your own products": "يمكنك تعديل منتجاتك فقط",
  "minPrice and maxPrice must be numbers":
    "يجب أن يكون السعران الأدنى والأعلى رقمين",
  "The product changed while you were saving. Please try again.":
    "تغيّر المنتج أثناء الحفظ. حاول مرة أخرى.",
  "Stock updated successfully": "تم تحديث المخزون",
  "One or more variants were not found": "لم يتم العثور على أحد الخيارات",
  "Not enough stock to remove that amount. Please refresh and try again.":
    "المخزون الحالي لا يكفي لإنقاص هذه الكمية. تم تحديث الأرقام، حاول مرة أخرى.",

  // Delivery
  "Delivery is not available in this wilaya": "التوصيل غير متاح في هذه الولاية",
  "Invalid wilaya code": "رمز الولاية غير صالح",

  // Uploads
  "Failed to delete image": "تعذّر حذف الصورة",
  "No image provided": "لم يتم إرسال أي صورة",
  "Public ID is required": "معرّف الصورة مطلوب",
  "You can only delete your own images": "يمكنك حذف صورك فقط",
  "File is too large (max 5MB)": "حجم الملف كبير جداً (الحد الأقصى 5 ميغابايت)",
  "Invalid file upload": "ملف غير صالح",
  "Only JPG, PNG and WEBP images are allowed": "يُسمح فقط بصور JPG وPNG وWEBP",

  // General
  "Invalid JSON body": "البيانات المرسلة غير صالحة",
  "Request body is too large": "حجم الطلب كبير جداً",
  "Invalid ID format": "المعرّف غير صالح",

  // AI assistant
  "The AI returned an unexpected answer. Please try again.":
    "أعاد المساعد إجابة غير متوقعة. حاول مرة أخرى.",
  "The AI assistant is busy or has reached its limit. Please try again later.":
    "المساعد الذكي مشغول أو بلغ الحد المسموح. حاول لاحقاً.",
  "The AI assistant is not configured": "المساعد الذكي غير مفعّل",
  "The AI assistant is unavailable right now": "المساعد الذكي غير متاح حالياً",
  "The AI could not process this text. Try rewording it.":
    "تعذّر على المساعد معالجة هذا النص. جرّب إعادة صياغته.",
};

// Messages with a number or a name inside (Arabic)
const PATTERNS_AR: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^Route not found:/, () => "العنوان المطلوب غير موجود"],
  [
    /^(\d+) sellers and their products deleted successfully$/,
    (m) => `تم حذف ${m[1]} بائع ومنتجاتهم بنجاح`,
  ],
  [
    /^(\d+) customers deleted successfully$/,
    (m) => `تم حذف ${m[1]} زبون بنجاح`,
  ],
  [
    /^(\d+) customers deleted\. (\d+) were kept because they have orders\.$/,
    (m) => `تم حذف ${m[1]} زبون. وتم الإبقاء على ${m[2]} لأن لديهم طلبات.`,
  ],
  [/^(\d+) products deleted successfully$/, (m) => `تم حذف ${m[1]} منتج بنجاح`],
  [
    /^At most (\d+) units per item$/,
    (m) => `الحد الأقصى ${m[1]} وحدة لكل منتج`,
  ],
  [
    /^Percentage discount cannot exceed (\d+)%$/,
    (m) => `لا يمكن أن تتجاوز نسبة الخصم ${m[1]}%`,
  ],
  [
    /^This group cannot be changed from /,
    () => "لا يمكن تغيير حالة هذه الشحنة إلى الحالة المطلوبة",
  ],
  [/^Unknown wilaya code: (.+)$/, (m) => `رمز الولاية غير معروف: ${m[1]}`],
];

// Store (French and English). The Arabic store uses the dictionary above.
const EXACT_STORE: Record<string, { fr: string; en: string }> = {
  "Invalid email or password": {
    fr: "E-mail ou mot de passe incorrect",
    en: "Invalid email or password",
  },
  "Email is already registered": {
    fr: "Cet e-mail est déjà utilisé",
    en: "This email is already registered",
  },
  "Current password is incorrect": {
    fr: "Le mot de passe actuel est incorrect",
    en: "Your current password is incorrect",
  },
  "Password must be at least 8 characters": {
    fr: "Le mot de passe doit contenir au moins 8 caractères",
    en: "Password must be at least 8 characters",
  },
  "Password is too long": {
    fr: "Le mot de passe est trop long (64 caractères maximum)",
    en: "The password is too long (64 characters max)",
  },
  "This password is too common. Choose a less predictable one": {
    fr: "Ce mot de passe est trop courant. Choisissez-en un moins prévisible",
    en: "This password is too common. Choose a less predictable one",
  },
  "Password must not be your email": {
    fr: "Le mot de passe ne doit pas être votre e-mail",
    en: "The password must not be your email",
  },
  "Password must not be your name": {
    fr: "Le mot de passe ne doit pas être votre nom",
    en: "The password must not be your name",
  },
  "Invalid or expired link": {
    fr: "Lien invalide ou expiré",
    en: "This link is invalid or has expired",
  },
  "Could not send the email. Please try again later": {
    fr: "Impossible d’envoyer l’e-mail. Réessayez plus tard.",
    en: "Could not send the email. Please try again later.",
  },
  "Too many login attempts, please try again in 15 minutes": {
    fr: "Trop de tentatives de connexion. Réessayez dans 15 minutes.",
    en: "Too many login attempts. Please try again in 15 minutes.",
  },
  "Too many attempts, please try again in 15 minutes": {
    fr: "Trop de tentatives. Réessayez dans 15 minutes.",
    en: "Too many attempts. Please try again in 15 minutes.",
  },
  "Too many attempts, please try again later": {
    fr: "Trop de tentatives. Réessayez plus tard.",
    en: "Too many attempts. Please try again later.",
  },
  "Too many accounts created, please try again later": {
    fr: "Trop de comptes créés. Réessayez plus tard.",
    en: "Too many accounts created. Please try again later.",
  },
  "Too many emails requested, please try again later": {
    fr: "Trop d’e-mails demandés. Réessayez plus tard.",
    en: "Too many emails requested. Please try again later.",
  },
  "Request blocked: it did not come from our website": {
    fr: "Requête bloquée : elle ne provient pas de notre site",
    en: "Request blocked: it did not come from our website",
  },
  "This account has been disabled. Please contact support.": {
    fr: "Ce compte a été désactivé. Veuillez contacter le support.",
    en: "This account has been disabled. Please contact support.",
  },
  "Your account has been disabled": {
    fr: "Votre compte a été désactivé",
    en: "Your account has been disabled",
  },
  "Not authorized, token expired": SESSION_EXPIRED,
  "Not authorized, token failed": SESSION_EXPIRED,
  "Not authorized, no token provided": SESSION_EXPIRED,
  "Not authorized, user no longer exists": SESSION_EXPIRED,
  "Order not found": {
    fr: "Commande introuvable",
    en: "Order not found",
  },
  "Customers can only cancel orders": {
    fr: "Les clients peuvent uniquement annuler des commandes",
    en: "Customers can only cancel orders",
  },
  "This order can no longer be cancelled by the customer": {
    fr: "Cette commande ne peut plus être annulée",
    en: "This order can no longer be cancelled",
  },
  "Order already created": {
    fr: "La commande a déjà été créée",
    en: "This order was already created",
  },
  "Delivery fee changed. Please review your checkout total.": {
    fr: "Les frais de livraison ont changé. Vérifiez le total de votre commande.",
    en: "The delivery fee changed. Please review your order total.",
  },
  "Delivery is not available in this wilaya": {
    fr: "La livraison n’est pas disponible dans cette wilaya",
    en: "Delivery is not available in this wilaya",
  },
  "The commune does not belong to the selected wilaya": {
    fr: "La commune n’appartient pas à la wilaya choisie",
    en: "The commune does not belong to the selected wilaya",
  },
  "File is too large (max 5MB)": {
    fr: "Le fichier est trop volumineux (5 Mo max)",
    en: "The file is too large (5MB max)",
  },
  "Only JPG, PNG and WEBP images are allowed": {
    fr: "Seules les images JPG, PNG et WEBP sont acceptées",
    en: "Only JPG, PNG and WEBP images are allowed",
  },
};

// `raw` is the backend message. Pass the HTTP status for errors; for a success
// message leave it out (an unknown success message gives "", so the caller's
// own text after `||` is used).
export function localizeApiMessage(raw: unknown, status = 200): string {
  const message = typeof raw === "string" ? raw.trim() : "";
  const lang = getLang();

  // Already Arabic: keep it
  if (message && lang === "ar" && /[\u0600-\u06FF]/.test(message)) {
    return message;
  }

  if (message) {
    if (lang === "ar") {
      if (EXACT_AR[message]) return EXACT_AR[message];
      for (const [pattern, build] of PATTERNS_AR) {
        const match = message.match(pattern);
        if (match) return build(match);
      }
    } else {
      const entry = EXACT_STORE[message];
      if (entry) return entry[lang];

      const units = message.match(/^At most (\d+) units per item$/);
      if (units) {
        return lang === "fr"
          ? `Maximum ${units[1]} unités par article`
          : `At most ${units[1]} units per item`;
      }
    }
  }

  return status >= 400 || status === 0 ? fallbackFor(status, lang) : "";
}
