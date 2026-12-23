// Turns the backend's English messages into the language the person reads:
// the store and the dashboards (/admin, /seller) both follow the page's locale.
type Lang = "ar" | "fr" | "en";

const LOCALES = ["ar", "fr", "en"];

const getLang = (): Lang => {
  if (typeof window === "undefined") return "ar";
  const [, first] = window.location.pathname.split("/");
  return (LOCALES.includes(first) ? first : "ar") as Lang;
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

// Dashboard (Arabic). The keys are the backend's English messages.
const EXACT_AR: Record<string, string> = {
  // Product reviews
  "You can review a product only after it was delivered to you":
    "يمكنك تقييم المنتج فقط بعد تسليمه إليك",
  "You already reviewed this product": "لقد قيّمت هذا المنتج من قبل",
  "Review not found": "التقييم غير موجود",
  "Choose a rating from 1 to 5 stars": "اختر تقييماً من 1 إلى 5 نجوم",
  "The review is too long (1000 characters at most)":
    "التعليق طويل جداً (1000 حرف كحد أقصى)",
  "Links are not allowed in a review": "الروابط غير مسموحة في التقييم",
  "Too many review changes. Please try again later":
    "عدد كبير من تعديلات التقييمات. حاول مرة أخرى لاحقاً.",
  // Accounts
  // Two-step verification (admin)
  "Invalid verification code": "رمز التحقق غير صحيح",
  "Verification code is required": "أدخل رمز التحقق",
  "Password is required": "أدخل كلمة المرور",
  "Your sign-in expired, please sign in again":
    "انتهت صلاحية تسجيل الدخول، يرجى تسجيل الدخول من جديد",
  "The authenticator code cannot be checked right now, use a backup code":
    "تعذّر التحقق من رمز التطبيق حالياً، استعمل رمز احتياط",
  "Two-factor login is not set up on the server yet":
    "التحقق بخطوتين غير مُعدّ على الخادم بعد",
  "Two-factor login is already turned on": "التحقق بخطوتين مفعّل بالفعل",
  "Two-factor login is not turned on": "التحقق بخطوتين غير مفعّل",
  "The setup expired, please start again":
    "انتهت صلاحية الإعداد، يرجى البدء من جديد",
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
  "The video must be uploaded from your dashboard":
    "يجب رفع الفيديو من لوحة التحكم الخاصة بك",
  "The video was not found. Please upload it again":
    "لم يتم العثور على الفيديو. ارفعه من جديد",
  "The video is too big: at most 50 MB and 90 seconds":
    "الفيديو كبير جداً: الحد الأقصى 50 ميغابايت و90 ثانية",
  "The video file could not be read":
    "تعذّرت قراءة ملف الفيديو. جرّب ملفاً آخر",
  "Could not check the video right now. Please try again":
    "تعذّر فحص الفيديو حالياً. حاول مرة أخرى",
  "Invalid video address": "عنوان الفيديو غير صالح",
  "Uploads are not configured": "رفع الملفات غير مُعدّ على الخادم",
  'kind must be "image" or "video"': "نوع الملف غير صالح",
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
  "Price is too high": "السعر مرتفع جداً",
  "Please confirm your email address before placing an order":
    "يرجى تأكيد بريدك الإلكتروني قبل إتمام الطلب. اضغط «إعادة إرسال» في الشريط الأعلى إن لم تجد الرسالة.",
  "You have too many orders waiting for confirmation. Please wait for the sellers to confirm them, or cancel one":
    "لديك طلبات كثيرة بانتظار التأكيد. انتظر حتى يؤكدها البائعون أو ألغِ أحدها قبل تقديم طلب جديد.",
  "Too many images uploaded. Please wait a while and try again":
    "تم رفع عدد كبير من الصور. انتظر قليلاً ثم حاول مرة أخرى.",
  "Too many images uploaded today. Please try again tomorrow":
    "بلغت الحد اليومي لرفع الصور. حاول مرة أخرى غداً.",
  "Stock is too high": "الكمية في المخزون كبيرة جداً",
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
  "Add at least one image before publishing":
    "أضف صورة واحدة على الأقل قبل النشر",
  "Too many imports. Please wait a few minutes and try again":
    "عمليات استيراد كثيرة. انتظر بضع دقائق ثم حاول مرة أخرى.",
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

// Dashboard messages in French (the English text is the backend message itself)
const EXACT_DASH_FR: Record<string, string> = {
  "Email already in use": "Cette adresse e-mail est déjà utilisée",
  "Email verified successfully": "Adresse e-mail confirmée",
  "Customer not found": "Client introuvable",
  "Seller not found": "Vendeur introuvable",
  "User not found": "Compte introuvable",
  "User no longer exists": "Compte introuvable",
  "Duplicate customer IDs are not allowed":
    "Des éléments en double ont été sélectionnés",
  "Duplicate seller IDs are not allowed":
    "Des éléments en double ont été sélectionnés",
  "Duplicate product IDs are not allowed":
    "Des éléments en double ont été sélectionnés",
  "One or more customer IDs are invalid":
    "Certains éléments sélectionnés ne sont pas valides",
  "One or more seller IDs are invalid":
    "Certains éléments sélectionnés ne sont pas valides",
  "One or more product IDs are invalid":
    "Certains éléments sélectionnés ne sont pas valides",
  "Please select at least one customer": "Sélectionnez au moins un client",
  "Please select at least one seller": "Sélectionnez au moins un vendeur",
  "Please select at least one product": "Sélectionnez au moins un produit",
  "Some customers were not found":
    "Certains clients sélectionnés sont introuvables",
  "Some sellers were not found":
    "Certains vendeurs sélectionnés sont introuvables",
  "Some of the selected customers have orders and cannot be deleted. Disable them instead.":
    "Certains clients sélectionnés ont des commandes et ne peuvent pas être supprimés. Désactivez leurs comptes à la place.",
  "Some of the selected sellers have orders and cannot be deleted. Disable them instead.":
    "Certains vendeurs sélectionnés ont des commandes et ne peuvent pas être supprimés. Désactivez leurs comptes à la place.",
  "This customer has orders and cannot be deleted. Disable the account instead.":
    "Ce client a des commandes et ne peut pas être supprimé. Désactivez son compte à la place.",
  "This seller has orders and cannot be deleted. Disable the account instead.":
    "Ce vendeur a des commandes et ne peut pas être supprimé. Désactivez son compte à la place.",
  "The logo must be an image uploaded from your dashboard":
    "Le logo doit être une image téléversée depuis votre tableau de bord",
  "The video must be uploaded from your dashboard":
    "La vidéo doit être téléversée depuis votre tableau de bord",
  "The video was not found. Please upload it again":
    "Vidéo introuvable. Téléversez-la à nouveau",
  "The video is too big: at most 50 MB and 90 seconds":
    "La vidéo est trop volumineuse : 50 Mo et 90 secondes au maximum",
  "The video file could not be read":
    "Le fichier vidéo n’a pas pu être lu. Essayez un autre fichier",
  "Could not check the video right now. Please try again":
    "Impossible de vérifier la vidéo pour le moment. Réessayez",
  "Invalid video address": "Adresse de la vidéo invalide",
  "Uploads are not configured":
    "Le téléversement n’est pas configuré sur le serveur",
  'kind must be "image" or "video"': "Type de fichier invalide",
  "You can delete up to 100 customers at once":
    "Vous pouvez supprimer 100 clients au maximum à la fois",
  "You can delete up to 100 sellers at once":
    "Vous pouvez supprimer 100 vendeurs au maximum à la fois",
  "You can delete up to 100 products at once":
    "Vous pouvez supprimer 100 produits au maximum à la fois",
  "You can update up to 100 products at once":
    "Vous pouvez modifier 100 produits au maximum à la fois",
  "You cannot delete your own account":
    "Vous ne pouvez pas supprimer votre propre compte",
  "You do not have permission to perform this action":
    "Vous n’avez pas la permission d’effectuer cette action",
  "A category cannot be its own parent":
    "Une catégorie ne peut pas être son propre parent",
  "A category with this slug already exists":
    "Une catégorie avec ce slug existe déjà",
  "Category not found": "Catégorie introuvable",
  "Parent category not found": "Catégorie parente introuvable",
  "Invalid category ID": "Identifiant de catégorie invalide",
  "Could not build a slug from the English name, please type one":
    "Impossible de créer le slug à partir du nom anglais, saisissez-le manuellement",
  "Delete or move its sub-categories first":
    "Supprimez ou déplacez d’abord ses sous-catégories",
  "Only 2 levels are allowed: choose a main category as the parent":
    "Deux niveaux seulement sont autorisés : choisissez une catégorie principale comme parent",
  "This category has sub-categories, so it cannot become a sub-category":
    "Cette catégorie contient des sous-catégories, elle ne peut donc pas devenir une sous-catégorie",
  "This category still has products. Hide it instead, or move its products first":
    "Cette catégorie contient encore des produits. Masquez-la plutôt, ou déplacez d’abord ses produits",
  "A valid sellerGroupId is required": "Identifiant d’expédition invalide",
  "Conflicting prices for the same checkout item":
    "Prix contradictoires pour le même article",
  "Invalid COD payment": "Mode de paiement invalide",
  "Invalid checkout key": "Clé de commande invalide",
  "Invalid from date": "Date de début invalide",
  "Invalid to date": "Date de fin invalide",
  "Invalid order number": "Numéro de commande invalide",
  "Invalid sellerId": "Identifiant de vendeur invalide",
  "Invalid status": "Statut invalide",
  "Invalid wilaya": "Wilaya invalide",
  "Payment can only be collected after delivery":
    "Le paiement ne peut être encaissé qu’après la livraison",
  "Seller group not found": "Expédition introuvable",
  "This checkout key was already used for different order details.":
    "Cette clé de commande a déjà été utilisée avec des données différentes.",
  "A price cannot be lower than the product's fixed discount. Remove or lower the discount first.":
    "Un prix ne peut pas être inférieur à la remise fixe du produit. Supprimez ou réduisez d’abord la remise.",
  "Discount end date must be after its start date":
    "La date de fin de la remise doit être postérieure à sa date de début",
  "Discount end date must be in the future":
    "La date de fin de la remise doit être dans le futur",
  "Invalid discount dates": "Dates de remise invalides",
  "Invalid discount details": "Détails de la remise invalides",
  "Invalid product selection (1–100 products)":
    "Sélection de produits invalide (de 1 à 100 produits)",
  "No matching products were found": "Aucun produit correspondant trouvé",
  "Product not found": "Produit introuvable",
  "Provide exactly one of: productIds, categoryId or all":
    "Indiquez des produits, une catégorie ou tout (une seule option)",
  "Some products were not found or have been deleted":
    "Certains produits sont introuvables ou ont été supprimés",
  "Some products were not found, are not yours, or were already deleted":
    "Certains produits sont introuvables, ne vous appartiennent pas ou ont déjà été supprimés",
  "The fixed discount must be lower than every affected product and variant price":
    "La remise fixe doit être inférieure au prix de chaque produit et variante concernés",
  "Unauthorized: You can only delete your own products":
    "Vous ne pouvez supprimer que vos propres produits",
  "Unauthorized: You can only edit your own products":
    "Vous ne pouvez modifier que vos propres produits",
  "You can only update your own products":
    "Vous ne pouvez modifier que vos propres produits",
  "minPrice and maxPrice must be numbers":
    "Les prix minimum et maximum doivent être des nombres",
  "Price is too high": "Le prix est trop élevé",
  "Too many images uploaded. Please wait a while and try again":
    "Trop d’images ont été envoyées. Patientez un moment puis réessayez.",
  "Too many images uploaded today. Please try again tomorrow":
    "Limite quotidienne d’envoi d’images atteinte. Réessayez demain.",
  "Stock is too high": "Le stock est trop élevé",
  "The product changed while you were saving. Please try again.":
    "Le produit a changé pendant l’enregistrement. Réessayez.",
  "Stock updated successfully": "Stock mis à jour",
  "One or more variants were not found":
    "Une ou plusieurs variantes sont introuvables",
  "Not enough stock to remove that amount. Please refresh and try again.":
    "Le stock actuel est insuffisant pour retirer cette quantité. Actualisez la page et réessayez.",
  "Invalid wilaya code": "Code de wilaya invalide",
  "Failed to delete image": "Impossible de supprimer l’image",
  "No image provided": "Aucune image envoyée",
  "Public ID is required": "L’identifiant de l’image est obligatoire",
  "You can only delete your own images":
    "Vous ne pouvez supprimer que vos propres images",
  "Invalid file upload": "Fichier invalide",
  "Invalid JSON body": "Les données envoyées sont invalides",
  "Request body is too large": "La requête est trop volumineuse",
  "Invalid ID format": "Identifiant invalide",
  "The AI returned an unexpected answer. Please try again.":
    "L’assistant a renvoyé une réponse inattendue. Réessayez.",
  "The AI assistant is busy or has reached its limit. Please try again later.":
    "L’assistant IA est occupé ou a atteint sa limite. Réessayez plus tard.",
  "The AI assistant is not configured": "L’assistant IA n’est pas activé",
  "The AI assistant is unavailable right now":
    "L’assistant IA n’est pas disponible pour le moment",
  "The AI could not process this text. Try rewording it.":
    "L’assistant n’a pas pu traiter ce texte. Essayez de le reformuler.",
  "Add at least one image before publishing":
    "Ajoutez au moins une image avant de publier",
  "Too many imports. Please wait a few minutes and try again":
    "Trop d’importations. Patientez quelques minutes puis réessayez.",
};

// Messages with a number or a name inside (French)
const PATTERNS_FR: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^Route not found:/, () => "L’adresse demandée est introuvable"],
  [
    /^(\d+) sellers and their products deleted successfully$/,
    (m) => `${m[1]} vendeur(s) et leurs produits supprimés avec succès`,
  ],
  [
    /^(\d+) customers deleted successfully$/,
    (m) => `${m[1]} client(s) supprimé(s) avec succès`,
  ],
  [
    /^(\d+) customers deleted\. (\d+) were kept because they have orders\.$/,
    (m) =>
      `${m[1]} client(s) supprimé(s). ${m[2]} conservé(s) car ils ont des commandes.`,
  ],
  [
    /^(\d+) products deleted successfully$/,
    (m) => `${m[1]} produit(s) supprimé(s) avec succès`,
  ],
  [
    /^At most (\d+) units per item$/,
    (m) => `Maximum ${m[1]} unités par article`,
  ],
  [
    /^Percentage discount cannot exceed (\d+)%$/,
    (m) => `La remise en pourcentage ne peut pas dépasser ${m[1]} %`,
  ],
  [
    /^This group cannot be changed from /,
    () =>
      "Le statut de cette expédition ne peut pas être changé vers le statut demandé",
  ],
  [/^Unknown wilaya code: (.+)$/, (m) => `Code de wilaya inconnu : ${m[1]}`],
];

// Store (French and English). The Arabic store uses the dictionary above.
const EXACT_STORE: Record<string, { fr: string; en: string }> = {
  // Product reviews
  "You can review a product only after it was delivered to you": {
    fr: "Vous pouvez noter un produit uniquement après sa livraison",
    en: "You can review a product only after it was delivered to you.",
  },
  "You already reviewed this product": {
    fr: "Vous avez déjà noté ce produit",
    en: "You already reviewed this product.",
  },
  "Review not found": {
    fr: "Avis introuvable",
    en: "Review not found.",
  },
  "Choose a rating from 1 to 5 stars": {
    fr: "Choisissez une note de 1 à 5 étoiles",
    en: "Choose a rating from 1 to 5 stars.",
  },
  "The review is too long (1000 characters at most)": {
    fr: "L'avis est trop long (1000 caractères maximum)",
    en: "The review is too long (1000 characters at most).",
  },
  "Links are not allowed in a review": {
    fr: "Les liens ne sont pas autorisés dans un avis",
    en: "Links are not allowed in a review.",
  },
  "Too many review changes. Please try again later": {
    fr: "Trop de modifications d'avis. Réessayez plus tard.",
    en: "Too many review changes. Please try again later.",
  },
  "Invalid verification code": {
    fr: "Code de vérification incorrect",
    en: "Invalid verification code.",
  },
  "Verification code is required": {
    fr: "Saisissez le code de vérification",
    en: "Enter the verification code.",
  },
  "Password is required": {
    fr: "Saisissez votre mot de passe",
    en: "Enter your password.",
  },
  "Your sign-in expired, please sign in again": {
    fr: "Votre connexion a expiré, veuillez vous reconnecter",
    en: "Your sign-in expired. Please sign in again.",
  },
  "The authenticator code cannot be checked right now, use a backup code": {
    fr: "Le code de l’application ne peut pas être vérifié pour le moment, utilisez un code de secours",
    en: "The app code cannot be checked right now. Please use a backup code.",
  },
  "Two-factor login is not set up on the server yet": {
    fr: "La vérification en deux étapes n’est pas encore configurée sur le serveur",
    en: "Two-step verification is not set up on the server yet.",
  },
  "Two-factor login is already turned on": {
    fr: "La vérification en deux étapes est déjà activée",
    en: "Two-step verification is already on.",
  },
  "Two-factor login is not turned on": {
    fr: "La vérification en deux étapes n’est pas activée",
    en: "Two-step verification is not on.",
  },
  "The setup expired, please start again": {
    fr: "La configuration a expiré, veuillez recommencer",
    en: "The setup expired. Please start again.",
  },
  "Please confirm your email address before placing an order": {
    fr: "Veuillez confirmer votre adresse e-mail avant de passer commande. Cliquez sur « Renvoyer » dans le bandeau en haut si vous n’avez pas reçu le message.",
    en: "Please confirm your email address before placing an order. Click “Resend” in the bar at the top if you did not get the message.",
  },
  "You have too many orders waiting for confirmation. Please wait for the sellers to confirm them, or cancel one":
    {
      fr: "Vous avez trop de commandes en attente de confirmation. Attendez que les vendeurs les confirment ou annulez-en une avant d’en passer une nouvelle.",
      en: "You have too many orders waiting for confirmation. Please wait for the sellers to confirm them, or cancel one before placing a new order.",
    },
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

      if (lang === "fr") {
        if (EXACT_DASH_FR[message]) return EXACT_DASH_FR[message];
        for (const [pattern, build] of PATTERNS_FR) {
          const match = message.match(pattern);
          if (match) return build(match);
        }
      } else if (
        // English: the backend text is already English. Only messages we know
        // (the dashboard dictionary) are shown; anything else gets the generic text.
        EXACT_AR[message] ||
        PATTERNS_AR.some(([pattern]) => pattern.test(message))
      ) {
        return message;
      }
    }
  }

  return status >= 400 || status === 0 ? fallbackFor(status, lang) : "";
}
