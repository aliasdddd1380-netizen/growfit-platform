# GrowFit 4.6.4 — فاز ۴.۶.۴: HIIT و Interval

نسخه موتور انرژی: 0.12.0. بر پایه بسته فاز ۴.۶.۳. مدل مستقل `A.exerciseEnergy.estimateIntervalTraining(input)` به هسته مشترک اضافه شد.

## مبنای علمی و تصمیم اجرایی
- استفاده از MET فعالیت متناظر در Compendium 2024 و کدهای اختصاصی سالمندان؛ پایه ۳٫۵ برای ۱۹–۵۹ سال و ۲٫۷ برای ۶۰ سال به بالا.
- محاسبه جداگانه بازه‌های کار، ریکاوری فعال، استراحت نشسته/ایستاده، گرم‌کردن و سردکردن. وقفه خارج از تمرین محاسبه نمی‌شود.
- Gross = sum(MET × baseline × weightKg × durationSeconds / 12000) و Net = sum((MET − 1) × baseline × weightKg × durationSeconds / 12000). اعداد قبل از گردکردن تجمیع می‌شوند.
- حداقل دو بازه کار با ریکاوری بین آن‌ها؛ کد فعالیت باید صریح و تأییدشده باشد. بازه‌ها باید غیرهمپوشان، دارای شناسه یکتا، مدت معتبر و منشأ واقعی/تخمینی باشند. مجموع مدت باید با مدت جلسه برابر باشد. مدت تجویزشده مربی به‌عنوان اجرای واقعی پذیرفته نمی‌شود.
- به‌جای فرض MET ثابت برای همه HIITها، از کدهای منتخب دویدن، پیاده‌روی، دوچرخه، هوازی و کالیستنیکس استفاده می‌شود. کد کل جلسه HIIT به هر بازه اعمال نمی‌شود. ACSM حالت پایدار نیز به بازه‌های شدید تعمیم داده نمی‌شود.
- METهای استراحت آرام تنها تقریب هستند؛ مصرف بالاتر اکسیژن در ریکاوری، سهم بی‌هوازی و تغییرات فردی اندازه‌گیری نشده‌اند. خروجی confidence=low و dataQuality=partial؛ EPOC و بازه پیش‌بینی null. اعتبارسنجی فیزیولوژیک اختصاصی انجام نشده است.

## قرارداد فراخوانی
```js
A.exerciseEnergy.estimateIntervalTraining({
  athlete:{ageYears:35,weightKg:70},
  activity:{activityFamily:'interval',method:'compendium_2024_segments'},
  session:{energyTrackingEnabled:true,completed:true,plannedOrActual:'actual',durationSeconds:180,durationSourceType:'estimated',segmentCoverageVerified:true},
  segments:[
    {segmentId:'a',segmentType:'work',durationSeconds:60,sourceType:'estimated',activityMode:'running',compendiumCode:'12070',compendiumCodeSource:'athlete_selected',compendiumMatchVerified:true},
    {segmentId:'b',segmentType:'passive_rest',durationSeconds:60,sourceType:'estimated',activityMode:'sitting',compendiumCode:'07021',compendiumCodeSource:'athlete_selected',compendiumMatchVerified:true},
    {segmentId:'c',segmentType:'work',durationSeconds:60,sourceType:'estimated',activityMode:'running',compendiumCode:'12070',compendiumCodeSource:'athlete_selected',compendiumMatchVerified:true}
  ]
})
```
خروجی نمونه: Gross=28.2 kcal، Net=24.5 kcal. مدل فقط در هسته قابل فراخوانی است؛ نگاشت خودکار از لاگ، نمایش کالری در پنل و اتصال تغذیه هنوز انجام نشده‌اند. ساختار پایگاه داده، شماتیک و مدل‌های قبلی تغییر نکرده‌اند.

## تست‌ها
۳۹/۳۹ جدید، ۱۵۹/۱۵۹ هسته، ۱۷/۱۷ UI smoke، ۱۱/۱۱ Adapter، ۱۴/۱۴ resistance، ۱۹/۱۹ bodyweight، ۲۵/۲۵ locomotion، ۳۱/۳۱ cycling، ۵۷/۵۷ aerobic، ۳۳/۳۳ Domain، ۷۷/۷۷ Backend. Build و syntax/manifest موفق. نصب ویندوز و مرورگر تعاملی در این فاز انجام نشده است.

## منابع
- https://pacompendium.com/conditioning-exercise/
- https://pacompendium.com/inactivity/
- https://pacompendium.com/older-adult-compendium/
- https://doi.org/10.1016/j.jshs.2023.10.010
