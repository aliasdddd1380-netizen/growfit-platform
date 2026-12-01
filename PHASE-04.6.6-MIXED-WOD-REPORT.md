# GrowFit 4.6.4 — فاز ۴.۶.۶ CrossFit و WOD

نسخه موتور `0.14.0`. تابع `A.exerciseEnergy.estimateMixed(input)` و دو مدل محدود `mixed_compendium_2024_adult` و `mixed_compendium_2024_older_adult` اضافه شدند.

## روش علمی و حدود کاربرد
مدل یک بلوک ترکیبی با زمان گزارش‌شده یا اندازه‌گیری‌شده، شامل ریکاوری عادی داخلی، را بر اساس کد فعالیت صریح و تأییدشده تخمین می‌زند. کد مستقل عمومی CrossFit فرض نشده است. قالب WOD (For Time، RFT، Ladder، Chipper، AMRAP، EMOM، Tabata، Death By، Work/Rest) شدت یا MET را تعیین نمی‌کند. انتخاب کد باید با توصیف کامل فعالیت مطابقت داشته باشد. هیچ محاسبه جداگانه برای ست‌ها و استراحت داخلی همین بلوک اضافه نمی‌شود؛ وقفه خارجی و گرم‌کردن/سردکردن جداگانه خارج از مدت بلوک هستند. این کنترل در API تک‌بلوک است؛ جلوگیری از همپوشانی میان فراخوانی‌ها به تجمیع‌کننده فاز پنج واگذار می‌شود.

| کد | فعالیت | MET |
|---|---|---:|
| 02032 | سیرکیت وزن بدن | 6.0 |
| 02034 | سیرکیت سبک | 3.5 |
| 02035 | سیرکیت متوسط | 5.0 |
| 02040 | سیرکیت شدید، همراه حرکت هوازی و استراحت کم | 7.5 |
| 02055 | سیرکیت مقاومتی / سوپرست متقابل / PHA | 5.8 |
| 02210 | تمرین تناوبی با تلاش متوسط | 7.0 |
| 02214 | تمرین تناوبی شدید مانند برپی و تاباتا | 11.0 |
| 0203560 | سیرکیت متوسط از نوع Parcour، ویژه سالمندان | 4.5 (MET60+) |

Gross = MET × baseline × kg × minutes / 200؛ Net = (MET−1) × baseline × kg × minutes / 200. مبنا ۳٫۵ برای سن ۱۹–۵۹ و ۲٫۷ برای ۶۰ سال به بالا. کد گروه سنی جایگزین خودکار نمی‌شود. EPOC و بازه پیش‌بینی null؛ اطمینان پایین و کیفیت داده partial. سهم بی‌هوازی و بازیابی به‌طور مستقل اندازه‌گیری نشده‌اند. این مدل برای CrossFit یا کاربران GrowFit اعتبارسنجی تجربی نشده است.

## ورودی API نمونه
```json
{"athlete":{"ageYears":35,"weightKg":70},"activity":{"activityFamily":"mixed","activityMode":"amrap","method":"compendium_2024_whole_block","compendiumCode":"02040","compendiumCodeSource":"athlete_selected","compendiumMatchVerified":true},"session":{"energyTrackingEnabled":true,"completed":true,"plannedOrActual":"actual","durationSeconds":1200,"durationSourceType":"estimated","blockDurationVerified":true,"durationIncludesInternalRecovery":true,"pausedDurationSeconds":0}}
```
مدت واقعی یا تقریبی بلوک لازم است؛ Time Cap یا زمان تجویزشده جایگزین نیست. کد 02040 فقط برای بلوک منطبق با توصیف آن قابل انتخاب است. مثال فوق صرفاً Fixture محاسباتی است. ورودی دارای بخش‌های فرزند غیرخالی رد می‌شود تا همان بلوک دو بار محاسبه نشود. فاز پنج باید Adapter عمومی، انتخاب کد در UI و تجمیع بدون همپوشانی را اضافه کند. مدل برنامه‌ریزی‌شده فعلاً فعال نشده است.

## آزمون‌ها
- ۵۳/۵۳ تست جدید؛ ۱۵۹/۱۵۹ تست هسته؛ همه مجموعه‌های قبلی tests/check.py موفق.
- Domain: 33/33؛ Backend: 77/77؛ Build هر دو پنل؛ بررسی syntax و manifest موفق.
- مرورگر تعاملی، نصب Windows و اعتبارسنجی تجربی انجام نشده‌اند. دیتابیس، Backend API، UI، تغذیه و شماتیک تغییر نکردند.

## منابع
- https://pacompendium.com/conditioning-exercise/
- https://pacompendium.com/older-adult-compendium/
- https://pacompendium.com/unite-conversions/
