# GrowFit 4.6.4 — فاز ۴.۶.۳: شنا و هوازی

نسخه هسته 0.11.0؛ مبنا بسته فاز ۴.۶.۲. مسیر مستقل `A.exerciseEnergy.estimateAerobic(input)` با ۲۷ کد Adult و ۵ کد Older Adult اضافه شد. انتخاب کد صریح است و از نام حرکت حدس زده نمی‌شود. مدل قبلی بدون تغییر فرمول حفظ شده است.

## مبنای علمی و محدوده
- Compendium 2024: شنا، ایروبیک آبی، الپتیکال، پله، طناب، ارگومتر پاروزنی، ایروبیک، رقص هوازی، دستگاه اسکی و زومبا.
- سن ۱۹–۵۹: MET پایه ۳٫۵؛ سن ۶۰+: MET60+ پایه ۲٫۷؛ کدهای اختصاصی الپتیکال، پاروزنی و کلاس تمرینی. مرجع سالمندان کد فعالیت آبی ندارد؛ در نتیجه شنا برای این گروه پشتیبانی نمی‌شود.
- Gross = MET × baseline × weightKg × minutes / 200؛ Net = (MET − 1) × baseline × weightKg × minutes / 200. فرض تقریبی ۵ kcal/L اکسیژن.
- خروجی فقط برای بازه فعال تکمیل‌شده با مدت measured/user_reported/estimated است؛ استراحت و وقفه در این بازه نباشد. در صورت نبود داده، کد نامتناسب یا غیرفعال‌بودن محاسبه، kcal برابر null است. EPOC و بازه پیش‌بینی null، confidence=low، dataQuality=partial.
- هیچ اتصال خودکار به پنل‌ها، انتخاب خودکار مدل یا تغذیه ایجاد نشده؛ مدل در هسته مشترک قابل فراخوانی است. شنا با چند سبک را باید در بازه‌های غیرهمپوشان جداگانه ثبت کرد؛ تجمیع نهایی به فاز بعدی اتصال مدل‌ها تعلق دارد.

## قرارداد نمونه
```js
A.exerciseEnergy.estimateAerobic({
  athlete:{ageYears:35,weightKg:70},
  activity:{activityFamily:'cardio',activityMode:'swimming',method:'compendium_2024',compendiumCode:'18240',compendiumCodeSource:'athlete_selected',compendiumMatchVerified:true},
  session:{energyTrackingEnabled:true,completed:true,plannedOrActual:'actual',durationSeconds:1800,durationSourceType:'estimated',pausedDurationSeconds:0}
})
```

## آزمون‌ها
- ۵۷/۵۷ تست جدید (همه ۳۲ کد، مرز سن، ورودی نامعتبر، تطابق فعالیت، توقف و منشأ زمان)؛ هسته ۱۵۹/۱۵۹؛ UI smoke ۱۷/۱۷؛ Adapter ۱۱/۱۱؛ فاز ۴.۴ ۱۴/۱۴؛ وزن بدن ۱۹/۱۹؛ دویدن ۲۵/۲۵؛ دوچرخه ۳۱/۳۱؛ Domain ۳۳/۳۳؛ Backend ۷۷/۷۷؛ Build و بررسی syntax/manifest موفق.
- تست‌ها بازتولید محاسباتی هستند نه اعتبارسنجی فیزیولوژیک. تست تعاملی مرورگر و نصب ویندوز در این مرحله انجام نشدند.
- برای سادگی فقط جدول منتخب اضافه شد؛ داده مسافت، ضربان، تکنیک شنا و سایر ضرایب شخصی لازم نیست. شدت و سبک باید با کد منتخب مطابقت داشته باشند.

## منابع
- https://pacompendium.com/water-activities/
- https://pacompendium.com/conditioning-exercise/
- https://pacompendium.com/older-adult-compendium/
- https://doi.org/10.1016/j.jshs.2023.10.010
- https://pubmed.ncbi.nlm.nih.gov/38242593/
