# GrowFit 4.6.4 — فاز ۴.۶.۵ ورزش‌های گروهی و بازی

نسخه موتور: `0.13.0`؛ تابع `A.exerciseEnergy.estimateSport(input)`؛ دو مدل محدود `sport_compendium_2024_adult` و `sport_compendium_2024_older_adult`.

## روش
از ۲۸ کد منتخب Adult Compendium و یک کد Older Adult (پیکل‌بال رقابتی 1552560) استفاده می‌شود. برای بزرگسالان، فوتبال، فوتسال، بسکتبال، والیبال، هندبال تیمی، هاکی، راگبی، بیسبال/سافت‌بال، آلتیمیت، تنیس، تنیس روی میز و بدمینتون پوشش داده شده‌اند. کد و حالت ورزش باید صریحاً منطبق و تأیید شده باشند؛ RPE و نام آزاد حرکت به ضریب کالری تبدیل نمی‌شوند.

Gross = MET × baseline × kg × minutes / 200؛ Net = (MET − 1) × baseline × kg × minutes / 200. مبنا ۳٫۵ برای ۱۹–۵۹ سال و ۲٫۷ برای ۶۰ سال به بالا؛ کدهای سنی جایگزین خودکار ندارند. زمان حضور شخص در بازی شامل توقف‌های عادی ذاتی بازی است؛ نیمکت، بین دو نیمه و وقفه طولانی خارج از بازه هستند. خروجی صرفاً تخمین جمعیتی با اطمینان پایین است، بازه پیش‌بینی و EPOC نامشخص‌اند.

## ورودی API
```json
{"athlete":{"ageYears":35,"weightKg":70},"activity":{"activityFamily":"sport","activityMode":"soccer","method":"compendium_2024","compendiumCode":"15610","compendiumCodeSource":"athlete_selected","compendiumMatchVerified":true},"session":{"completed":true,"plannedOrActual":"actual","energyTrackingEnabled":true,"durationSeconds":1800,"durationSourceType":"estimated","participationDurationVerified":true,"pausedDurationSeconds":0}}
```

کد 15610 برای فوتبال تفریحی MET=7 است. شناسه‌های ورزشی در جدول SPORT_ADULT_MET و SPORT_OLDER_MET در سورس قرار دارند. مقدار زمان تجویزشده، نامشخص، غیرمثبت، بیش از ۲۴ ساعت، زمان شامل نیمکت/بین دو نیمه/وقفه و تطابق تأییدنشده رد می‌شود. انتخاب مدل همچنان صریح است؛ مسیر UI، Adapter عمومی و محاسبه برنامه‌ریزی‌شده به فاز بعد موکول شده‌اند.

## تست‌ها
- ۵۷/۵۷ تست اختصاصی ورزش، ۱۵۹/۱۵۹ تست هسته، تمام تست‌های مرحله‌های قبلی در tests/check.py موفق.
- Domain: 33/33 موفق؛ Backend: ۷۷/۷۷ موفق؛ Build هر دو پنل و بررسی syntax/manifest موفق.
- تست مرورگر تعاملی و نصب ویندوز انجام نشده است؛ اعتبارسنجی آزمایشگاهی انجام نشده است. API Backend، دیتابیس، UI و تغذیه تغییر نکردند. مدل سالمندان برای ورزش‌های تیمی متداول به علت نبود کد متناظر در مرجع فعال نشده است.

## منابع
- https://pacompendium.com/sports/
- https://pacompendium.com/older-adult-compendium/
- https://pacompendium.com/unite-conversions/
