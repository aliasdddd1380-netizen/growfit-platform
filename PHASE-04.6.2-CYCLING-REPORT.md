# GrowFit 4.6.4 — فاز ۴.۶.۲: دوچرخه‌سواری

نسخه موتور: 0.10.0. مبنا: بسته Phase 4.6.1. این فاز API محاسباتی مستقل `A.exerciseEnergy.estimateCycling(input)` را اضافه می‌کند؛ UI، تغذیه و Backend API تغییر نکرده‌اند.

## مدل‌ها
- Compendium 2024: ۱۴ کد منتخب Adult (۱۹ تا ۵۹ سال) و ۵ کد منتخب Older Adult (۶۰ سال به بالا، فقط دوچرخه ثابت). کد و محیط باید صریحاً تأیید شده باشند. MET پایه ۳٫۵ و ۲٫۷ به‌ترتیب؛ Gross = MET × baseline × weight / 200 × minutes؛ Net = (MET−1) × baseline × weight / 200 × minutes.
- ACSM: دوچرخه ارگومتر پا، توان واقعی دستگاه ۵۰–۲۰۰ وات، cadence ۵۰–۶۰ rpm، شدت پایدار؛ دامنه محافظه‌کارانه پیاده‌سازی ۱۹–۵۹ سال. VO2 = 7 + 1.8 × 6.12 × watts / weightKg. Gross = VO2 × weightKg × minutes / 200؛ Net = (VO2−3.5) × weightKg × minutes / 200. مدل تقریب ۵ kcal/L اکسیژن دارد.
- زمان فعال تکمیل‌شده با منشأ measured/user_reported/estimated؛ وقفه از زمان ورودی حذف شود. مقاومت دستگاه یا وات تجویزشده به‌عنوان توان واقعی پذیرفته نمی‌شود. EPOC و range برابر null؛ confidence=low، dataQuality=partial. انتخاب مدل صریح است؛ بدون مسیر fallback خودکار یا ترکیب دو تخمین. ضرایب باد، شیب، راندمان و GPS اضافه نشده‌اند.

## قرارداد کوتاه
```
{
  athlete: {ageYears:35, weightKg:70},
  activity: {activityFamily:'cardio', activityMode:'cycling', cyclingSetting:'outdoor', method:'compendium_2024', compendiumCode:'01016', compendiumCodeSource:'athlete_selected', compendiumMatchVerified:true},
  session: {energyTrackingEnabled:true, completed:true, plannedOrActual:'actual', durationSeconds:1800, durationSourceType:'estimated', pausedDurationSeconds:0}
}
```
برای ACSM: cyclingSetting='stationary', method='acsm_cycle_ergometer', ergometerType='leg', steadyState=true, powerWatts=100, powerSourceType='measured' یا 'user_reported' (خوانده‌شده از دستگاه)، cadenceRpm=55. هیچ کد MET در این مسیر استفاده نمی‌شود.

## آزمون‌ها
- ۳۱/۳۱ تست دوچرخه؛ هسته ۱۵۹/۱۵۹؛ UI smoke ۱۷/۱۷؛ Adapter ۱۱/۱۱؛ فاز ۴.۴ ۱۴/۱۴؛ وزن بدن ۱۹/۱۹؛ دویدن ۲۵/۲۵؛ Domain ۳۳/۳۳؛ Backend ۷۷/۷۷؛ checks ۳۳/۳۳ شامل syntax/manifest و اجرای مجموعه‌های JS. Build هر دو پنل موفق.
- نمونه مصنوعی ۷۰ کیلو، ۳۰ دقیقه، ۷ MET: Gross 257.3، Net 220.5 kcal. ارگومتر ۱۰۰ وات: Gross 238.7، Net 202.0 kcal.
- تست واقعی مرورگر، نصب ویندوز و اعتبارسنجی آزمایشگاهی انجام نشده‌اند. این اعداد تخمین جمعیتی‌اند.

## منابع
- https://pacompendium.com/bicycling/
- https://pacompendium.com/older-adult-compendium/
- https://doi.org/10.14814/phy2.12500 (محدودیت معادله ACSM و cadence)
- https://www.ideafit.com/how-to-calculate-calories-expended/ (محدوده cadence و بار)
