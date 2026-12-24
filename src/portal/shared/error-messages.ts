// Translate API messages at the display boundary; language paths alone cannot do this.
const arabic: Record<string, string> = {
  'Discount amounts must use at most two decimal places':'أدخل مبلغ الخصم بالريال مع منزلتين عشريتين كحد أقصى.',
  'Discount amount is outside the supported range':'المبلغ يتجاوز الحد المسموح وهو مليون ريال.',
  'Enter a valid discount code':'أدخل رمزًا من ٣ إلى ٣٢ حرفًا باستخدام الحروف الإنجليزية والأرقام والشرطات فقط.',
  'Select a valid discount type':'اختر نوع خصم صالحًا.',
  'Enter a valid discount value':'أدخل قيمة خصم موجبة. النسبة المئوية يجب أن تكون عددًا صحيحًا من ١ إلى ٩٠.',
  'Discount cap must be greater than zero':'يجب أن يكون الحد الأقصى للخصم أكبر من صفر.',
  'Discount end must be after its start':'يجب أن يكون وقت انتهاء الرمز بعد وقت بدايته.',
  'Discount usage limit must be between 1 and 1000000':'عدد الاستخدامات يجب أن يكون عددًا صحيحًا من ١ إلى مليون.',
  'Discount must leave at least SAR 1.00 payable':'يجب أن يبقى مبلغ ريال واحد على الأقل للدفع بعد الخصم.',
  'Discount code is invalid, expired or unavailable for this booking':'رمز الخصم غير صالح أو منتهي أو غير متاح لهذا الحجز. تحقق من الشروط أو أزل الرمز.',
  'Discount code already exists':'رمز الخصم موجود بالفعل. اختر رمزًا آخر.',
  'Discount code not found':'لم يتم العثور على رمز الخصم.',
  'Choose uploaded images from the site library':'اختر صورًا مرفوعة من مكتبة الموقع، لا من مكتبة فندق آخر.',
  'This image position accepts one image':'هذا الموضع يقبل صورة واحدة فقط. استبدل الصورة الحالية.',
  'The site image library has reached its 200-image storage limit':'بلغت مكتبة الموقع حد تخزين ٢٠٠ صورة. راجع مسؤول التخزين.',
  'Image processing is busy. Please try again shortly.':'معالجة الصور مشغولة حاليًا. انتظر قليلًا ثم حاول مجددًا.',
  'Image storage is unavailable. Please try again.':'خدمة تخزين الصور غير متاحة حاليًا. انتظر قليلًا ثم أعد المحاولة.',
  'Image must be no larger than 5 MB':'يجب أن تكون الصورة غير فارغة وألا يتجاوز حجمها ٥ ميغابايت.',
  'Upload a valid non-animated JPEG, PNG or WebP image (up to 20 megapixels)':'ارفع صورة سليمة غير متحركة بصيغة JPEG أو PNG أو WebP، لا تتجاوز ٢٠ ميغابكسل.',
  'Upload an image file':'اختر ملف صورة للرفع.',
  'This hotel has reached its 100-image storage limit':'بلغ الفندق الحد الأقصى لتخزين ١٠٠ صورة. تواصل مع مسؤول التخزين.',
  'Too many image uploads. Please try again shortly.':'عمليات رفع الصور كثيرة. انتظر قليلًا ثم حاول مجددًا.',
  'Choose uploaded images belonging to this hotel':'اختر صورًا مرفوعة لهذا الفندق فقط.',
  'Image not found':'لم يتم العثور على الصورة.',
  'City already exists; choose it from the city list':'المدينة مسجلة بالفعل. اخترها من قائمة المدن.',
  'Choose a registered city':'اختر مدينة مسجلة، أو أضف مدينة أولًا من قسم المدن والوجهات.',
  'Payout not found': 'لم يتم العثور على دفعة الفندق.',
  'Select 1 to 100 different ledger entries': 'اختر من ١ إلى ١٠٠ سجل مختلف للفندق.',
  'Idempotency key already used for another payout': 'مرجع المحاولة مرتبط بدفعة فندق مختلفة. راجع السجل.',
  'Payout items must belong to one hotel': 'يجب أن تكون جميع حصص الدفعة لفندق واحد.',
  'Payout requires a recorded positive hotel share': 'يجب تسجيل حصة الفندق المعتمدة بقيمة موجبة أولًا.',
  'Hotel share is reserved by a payout batch': 'حصة الفندق محجوزة لدفعة قائمة. راجع الدفعة قبل تعديلها.',
  'Payout blocked by payment or refund reconciliation': 'يجب مراجعة الدفعة والاستردادات والمبالغ المحجوزة قبل تسوية الفندق.',
  'Payout amount exceeds supported limit': 'مجموع الدفعة يتجاوز الحد المدعوم. قسمها إلى دفعات أصغر.',
  'Only draft payouts can be voided': 'يمكن إلغاء المسودات فقط. النتيجة غير المؤكدة تحتاج مراجعة.',
  'Payout has already been executed or voided': 'تم تنفيذ الدفعة أو إلغاء المسودة بالفعل. لا تعِد التنفيذ.',
  'Payout snapshot no longer matches ledger': 'تغير السجل المالي للدفعة. أوقف الإجراء وراجع السجلات.',
  'Simulation reference does not match payout': 'مرجع المحاكاة لا يطابق دفعة الفندق.',
  'Only uncertain payouts can be reconciled': 'يمكن مراجعة نتيجة غير مؤكدة فقط.',
  'External settlement reference is required': 'أدخل مرجع التسوية التي تمت خارج النظام.',
  'External reference requires a settled record': 'المرجع الخارجي متاح عند تسجيل تسوية خارجية فقط.',
  'External settlement reference is already recorded': 'تم تسجيل هذا المرجع الخارجي بالفعل. راجع السجل لمنع التكرار.',
  'Cancellation reconciliation requires a cancelled booking': 'مراجعة سياسة الإلغاء متاحة لحجز ملغى فقط.',
  'Payment not found': 'لم يتم العثور على الدفعة.',
  'Refund not found': 'لم يتم العثور على الاسترداد.',
  'Original-payment refund blocked after cancellation rejection; unknown funding requires reconciliation': 'رُفض طلب الإلغاء؛ لا يمكن استرداد الدفعة الأصلية. إذا كانت دفعة التمويل غير محددة، يجب مراجعة السجل المالي أولًا.',
  'Idempotency key already used for another refund': 'مرجع المحاولة مرتبط باسترداد مختلف. راجع السجل قبل المحاولة مجددًا.',
  'Only paid payments can be refunded': 'الاسترداد متاح لدفعة ناجحة لم تُسترد بالكامل فقط.',
  'Refund amount exceeds unreserved payment balance': 'مبلغ الاسترداد يتجاوز رصيد الدفعة بعد الاستردادات والمبالغ المحجوزة.',
  'Booking funding is ambiguous; financial reconciliation is required': 'دفعة تمويل الحجز غير محددة بوضوح. يجب مراجعة السجل المالي أولًا.',
  'Refund would consume the hotel share; reconcile the ledger first': 'الاسترداد يتعارض مع حصة الفندق المسجلة. راجع السجل وحدد الحصة المعتمدة أولًا.',
  'Hotel share exceeds payment balance after refunds': 'حصة الفندق تتجاوز الرصيد المتبقي بعد الاستردادات والمبالغ المحجوزة.',
  'Finance simulation requires local mock payments; real money execution is disabled': 'المحاكاة متاحة للمدفوعات التجريبية المحلية فقط. تحريك الأموال الحقيقية معطل.',
  'Only draft refunds can be voided': 'يمكن إلغاء مسودات الاسترداد غير المنفذة فقط. النتيجة غير المؤكدة تحتاج مراجعة.',
  'Refund has already been executed or voided': 'تم تنفيذ هذا الاسترداد أو إلغاء مسودته بالفعل. راجع السجل ولا تعِد التنفيذ.',
  'Simulation reference does not match refund': 'مرجع المحاكاة لا يطابق هذا الاسترداد.',
  'Only uncertain refunds can be reconciled': 'يمكن مراجعة نتيجة الاسترداد غير المؤكدة فقط.',
  'Only unarrived confirmed bookings can request cancellation': 'طلبات الإلغاء متاحة للحجوزات المؤكدة التي لم تسجل الوصول فقط.',
  'Only unarrived confirmed bookings can be cancelled': 'لا يمكن إلغاء حجز بعد تسجيل الوصول أو تغيير حالته من مؤكد.',
  'A cancellation request is already pending': 'يوجد طلب إلغاء قيد المراجعة لهذا الحجز بالفعل. حدّث القائمة.',
  'Cancellation request has already been decided': 'تم اتخاذ قرار بشأن طلب الإلغاء بالفعل. حدّث القائمة لعرض القرار.',
  'Idempotency key already used for another cancellation request': 'هذا الطلب مرتبط بمحاولة سابقة مختلفة. حدّث الصفحة ثم راجع سجل طلباتك.',
  'Cancelled or cancellation-pending booking needs financial reconciliation before a hotel payout': 'هذا الحجز ملغى أو لديه طلب إلغاء قيد المراجعة. راجع المدفوعات وحصة الفندق قبل تسجيل تسوية.',
  'Publish the hotel before enabling booking, or disable booking before unpublishing': 'اعرض الفندق في القائمة قبل تفعيل الحجز، أو عطّل الحجز قبل إخفاء الفندق.',
  'Invalid or expired password recovery code': 'رمز استعادة كلمة المرور غير صحيح أو انتهت صلاحيته. اطلب رمزًا جديدًا.',
  'Current password is incorrect': 'كلمة المرور الحالية غير صحيحة.',
  'Password recovery is not configured': 'استعادة كلمة المرور غير مهيأة بعد. تواصل مع الدعم.',
  'Password recovery email is unavailable. Please contact support.': 'بريد استعادة كلمة المرور غير متاح حاليًا. تواصل مع الدعم.',
  'Too many password recovery requests. Please try again later.': 'طلبات استعادة كلمة المرور كثيرة. انتظر ثم حاول مجددًا.',
  'Too many password recovery attempts. Please try again later.': 'محاولات استعادة كلمة المرور كثيرة. انتظر ثم حاول مجددًا.',
  "Invalid credentials": "البريد الإلكتروني أو كلمة المرور غير صحيحة.",
  "Invalid or expired verification code": "رمز التحقق غير صحيح أو انتهت صلاحيته. حاول مجددًا برمز حديث.",
  "Invalid or expired sign-in code": "رمز الدخول غير صحيح أو انتهت صلاحيته.",
  "Invalid or expired recovery code": "رمز استعادة الحجز غير صحيح أو انتهت صلاحيته.",
  "Stay date must be today or later": "يجب أن يكون تاريخ الإقامة اليوم أو في يوم لاحق.",
  "Invalid stay date": "تاريخ الإقامة غير صالح.",
  "Inventory range must contain 1–90 days": "يجب أن تشمل فترة التوفر من يوم واحد إلى ٩٠ يومًا.",
  "Allotment cannot be lower than blocked, held, and booked rooms": "لا يمكن أن يكون إجمالي الغرف أقل من مجموع الغرف المحجوبة والمحجوزة والمؤقتة.",
  "Block would conflict with held or booked rooms": "عدد الغرف المطلوب حجبه يتعارض مع الحجوزات القائمة أو المؤقتة.",
  "Invalid allotment or price": "تحقق من عدد الغرف والسعر المدخلين.",
  "Invalid blocked room count": "عدد الغرف المحجوبة غير صالح.",
  "Too many guests for selected rooms": "عدد الضيوف يتجاوز سعة الغرف المحددة.",
  "Invalid room or guest count": "تحقق من عدد الغرف والضيوف.",
  "Hotel share must be set and cannot exceed gross": "حدد حصة الفندق بحيث لا تتجاوز إجمالي الحجز.",
  "Settled entry is immutable": "لا يمكن تعديل تسوية تم تسجيلها كمكتملة.",
  "Notification is not eligible for retry": "لا يمكن إعادة إرسال هذا الإشعار؛ قد تكون صلاحيته انتهت أو محتواه لم يعد متاحًا.",
  "Inventory not set for this day": "لم يُحدد توفر الغرف لهذا اليوم.",
  "Hotel is not assigned to this account": "هذا الفندق غير مكلّف به هذا الحساب.",
  "Room does not belong to assigned hotel": "هذه الغرفة لا تنتمي إلى الفندق المكلّف به.",
  "Insufficient permissions": "ليست لديك صلاحية تنفيذ هذا الإجراء.",
  "Authentication required": "يرجى تسجيل الدخول للمتابعة.",
  "Invalid or expired session": "انتهت جلسة الدخول. يرجى تسجيل الدخول مجددًا.",
  "Invalid or expired customer session": "انتهت جلسة الدخول. يرجى تسجيل الدخول مجددًا.",
  "Invalid session": "جلسة الدخول غير صالحة. سجّل الدخول مجددًا.",
  "Reauthentication failed": "تعذر التحقق من كلمة المرور أو رمز تطبيق التحقق.",
  "Customer account is inactive": "الحساب غير نشط. تواصل مع الدعم.",
  "Check-in is outside the stay window": "تسجيل الوصول غير متاح خارج فترة الإقامة.",
  "Cannot check out before arrival": "لا يمكن تسجيل المغادرة قبل الوصول.",
  "No-show is available after the arrival day": "يمكن تسجيل عدم الحضور بعد يوم الوصول.",
  "Only confirmed bookings can be checked in": "يمكن تسجيل الوصول للحجوزات المؤكدة فقط.",
  "Only checked-in bookings can be checked out": "يجب تسجيل الوصول قبل تسجيل المغادرة.",
  "Only unarrived confirmed bookings can be marked no-show": "عدم الحضور متاح للحجوزات المؤكدة التي لم تسجل الوصول فقط.",
  "Customer sign-in is not configured": "خدمة البريد اللازمة لإنشاء الحساب غير مهيأة حاليًا. يمكنك الدخول بحساب قائم أو التواصل مع الدعم.",
  "Email recovery is currently unavailable. Please contact support.": "استعادة الدخول بالبريد غير متاحة حاليًا. تواصل مع الدعم.",
  "Online checkout is not configured": "الدفع الإلكتروني غير متاح حاليًا.",
  "Checkout expired": "انتهت مهلة الدفع. تحقق من حالة الحجز قبل بدء دفع جديد.",
  "Hold expired": "انتهت مدة الحجز المؤقت. تحقق من التوفر مجددًا.",
  "Hold has expired or was already confirmed": "انتهى الحجز المؤقت أو تم تأكيده مسبقًا.",
  "Could not verify payment with provider": "تعذر التحقق من الدفع. تحقق من حالته قبل إعادة الدفع.",
  "Payment verification failed": "تعذر التحقق من الدفع. تواصل مع الدعم قبل إعادة المحاولة.",
};
export function localizeError(message: string, language: string): string {
  if (language !== "ar" || /[\u0600-\u06ff]/.test(message)) return message;
  const countdown = message.match(/^(.*) \((\d+)s\)$/);
  if (countdown) return `${localizeError(countdown[1], language)} (المتبقي ${countdown[2]} ثانية)`;
  if (arabic[message]) return arabic[message];
  if (/^Too many/.test(message)) return "تم تجاوز عدد المحاولات المسموح. انتظر انتهاء الوقت الموضح ثم حاول مجددًا.";
  if (/^Not enough rooms on /.test(message)) return `لا تتوفر غرف كافية في ${message.replace(/^Not enough rooms on /, "")}.`;
  if (/^No inventory set for /.test(message)) return `لم يُحدد توفر الغرف في ${message.replace(/^No inventory set for /, "")}.`;
  if (/^Calendar range/.test(message)) return "فترة عرض التقويم غير صالحة أو تتجاوز المدة المسموح بها.";
  if (/not found/i.test(message)) return "لم يتم العثور على السجل المطلوب. حدّث القائمة ثم حاول مجددًا.";
  if (/server could not be reached|Failed to fetch/i.test(message)) return "تعذر الاتصال بالخادم. تحقق من الاتصال؛ وإذا بدأت الدفع، تحقق من حالته قبل الدفع مرة أخرى.";
  if (/already exists|duplicate|conflict/i.test(message)) return "هذه البيانات مستخدمة أو تتعارض مع سجل موجود. تحقق منها وحاول مجددًا.";
  if (/Too small|Too big|Invalid input|Invalid string|Invalid format|expected|: /.test(message)) {
    if (/password/i.test(message)) return /(?:>=|≥|at least|minimum|contain)\s*12\b/i.test(message)?"تحقق من كلمة المرور: كلمة المرور الجديدة يجب أن تتكون من ١٢ إلى ٢٠٠ حرف.":"تحقق من كلمة المرور: كلمة المرور الجديدة يجب أن تتكون من ١٦ إلى ٢٠٠ حرف.";
    if (/maxGuests/.test(message)) return "يجب أن تكون سعة الغرفة عددًا صحيحًا من ١ إلى ٢٠ ضيفًا.";
    if (/slug/.test(message)) return "رابط الفندق يجب أن يحتوي على حروف إنجليزية صغيرة وأرقام وشرطات فقط. تحقق أيضًا من طوله.";
    if (/email/i.test(message)) return "أدخل عنوان بريد إلكتروني صالحًا.";
    if (/totp|code/i.test(message)) return "تحقق من رمز التحقق وعدد أرقامه.";
    return "تحقق من الحقول المطلوبة وتنسيقها وحدود القيم الموضحة بجانبها.";
  }
  // Do not expose English-only server internals in the Arabic interface.
  if (/^[\x00-\x7f\s–—]+$/.test(message)) return "تعذر إكمال الطلب. تحقق من البيانات وحاول مجددًا، أو تواصل مع الدعم إذا استمرت المشكلة.";
  return message;
}
