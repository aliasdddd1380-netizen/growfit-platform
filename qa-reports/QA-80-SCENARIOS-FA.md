# گزارش آزمون یکپارچه GrowFit — ۸۰ سناریو

**نتیجهٔ آزمون‌های قراردادی/یکپارچه:** ۸۰ از ۸۰ موفق، صفر شکست.

این ۸۰ سناریو ترکیبی از بررسی ساختار خروجی‌های Build، اجرای توابع واقعی موتور انرژی، قواعد شماتیک و اجرای واقعی منطق تایمر در محیط Node است. این گزارش را نباید با ۸۰ تست کامل مرورگر/End-to-End اشتباه گرفت؛ آزمون تعاملی Chrome/Edge جداگانه گزارش شده است.

## ۱ تا ۱۸ — پنل مربی و شماتیک

- [PASS] 01 coach plan contains embedded schematic mount
- [PASS] 02 coach loads schematic stylesheet
- [PASS] 03 coach loads muscle-map data bundles
- [PASS] 04 coach loads workspace controller
- [PASS] 05 schematic assets are lazy-loaded by controller
- [PASS] 06 catalog contains 315 exercise records
- [PASS] 07 muscle registry contains 22 groups
- [PASS] 08 relation data remains explicitly draft
- [PASS] 09 coach picker supports any/all match modes
- [PASS] 10 stable schematic exercise ID is persisted
- [PASS] 11 selected variant ID is persisted
- [PASS] 12 selected filter groups are stored separately
- [PASS] 13 legacy m/s fields are copied from exact library entry
- [PASS] 14 no automatic old Back category conversion
- [PASS] 15 superset members can use independent muscle selection
- [PASS] 16 triset/giant-set target selection policy is defined
- [PASS] 17 giant-set extension cap is eight
- [PASS] 18 pre/post-exhaustion classification requires coach review

## ۱۹ تا ۳۶ — پنل ورزشکار و تایمر

- [PASS] 19 student page does not mount coach schematic picker
- [PASS] 20 student page does not load coach workspace controller
- [PASS] 21 student page exposes read-only schematic trigger
- [PASS] 22 athlete schematic is explicitly read-only
- [PASS] 23 athlete schematic is rendered as a modal preview
- [PASS] 24 student page loads v9 per-set timer
- [PASS] 25 timer start is restricted to student role
- [PASS] 26 timer exposes a start-set action
- [PASS] 27 timer exposes an end-set action
- [PASS] 28 manual duration fallback exists
- [PASS] 29 active-set floating banner exists
- [PASS] 30 active stopwatch blocks workout completion
- [PASS] 31 execution mode is snapshotted on each set
- [PASS] 32 WOD movement mode can be configured separately
- [PASS] 33 seven execution mode options are defined
- [PASS] 34 simultaneous active set timers are blocked
- [PASS] 35 manual set duration is bounded to 1..7200 seconds
- [PASS] 36 student timer keeps old completion field d for compatibility

## ۳۷ تا ۵۴ — موتور محاسبه انرژی

- [PASS] 37 energy engine remains version 0.15.0
- [PASS] 38 strength system classifies as resistance
- [PASS] 39 steady cardio classifies as cardio
- [PASS] 40 HIIT classifies as interval
- [PASS] 41 small-sided game classifies as sport
- [PASS] 42 WOD classifies as mixed
- [PASS] 43 pounds convert to kilograms
- [PASS] 44 meters convert to centimeters
- [PASS] 45 timeline aggregates work and rest segments
- [PASS] 46 overlapping segment timestamps are rejected
- [PASS] 47 negative duration is rejected
- [PASS] 48 missing body weight is reported
- [PASS] 49 TDEE including training blocks exercise addition
- [PASS] 50 unknown TDEE basis blocks addition
- [PASS] 51 valid explicit manual net approval is permitted
- [PASS] 52 missing athlete confirmation blocks net addition
- [PASS] 53 planned energy cannot change daily nutrition budget
- [PASS] 54 incomplete block coverage cannot change budget

## ۵۵ تا ۷۲ — اتصال تایمر، ذخیره‌سازی و انتشار

- [PASS] 55 stopwatch writes energyTiming measured source
- [PASS] 56 manual timer writes energyTiming estimated source
- [PASS] 57 measured rest is copied into engine restOverrides
- [PASS] 58 rest override keeps measured source type
- [PASS] 59 timer does not silently enable energy tracking
- [PASS] 60 coach energy mode remains a separate movement metadata field
- [PASS] 61 service worker cache includes timer asset
- [PASS] 62 service worker cache includes schematic workspace
- [PASS] 63 backend serves timer asset
- [PASS] 64 backend serves CSS with text/css MIME type
- [PASS] 65 regular build invokes integrated feature builder
- [PASS] 66 integrated builder refuses mismatched coach insertion anchor
- [PASS] 67 schematic preserves legacy exercise categories
- [PASS] 68 heat-map bundle labels its source as internal draft
- [PASS] 69 heat-map effective-set weights are primary=1 secondary=.5 stabilizer=.25
- [PASS] 70 energy engine file is preserved from Phase 7.1 base
- [PASS] 71 nutrition manual-approval guard remains in student app
- [PASS] 72 coach energy accounting and nutrition approval remain present
- [PASS] 73 athlete schematic catalog is decoded explicitly as UTF-8
- [PASS] 74 integration build is safe for an already-integrated coach and athlete page

## ۷۵ تا ۸۰ — آزمون رفتاری واقعی تایمر در محیط Node

- [PASS] 75 timer API is installed on the GrowFit action object
- [PASS] 76 start set records stopwatch start and execution snapshot
- [PASS] 77 second concurrent set is rejected
- [PASS] 78 end set writes measured energyTiming in engine schema
- [PASS] 79 starting next set closes previous rest into measured restOverrides
- [PASS] 80 manual timing writes estimated energyTiming and does not claim measurement

## وضعیت آزمون مرورگر/API — اجرای قبلی ۶۶ سناریو

- ۴۷ سناریو موفق
- صفر سناریوی FAIL
- ۱۹ سناریو BLOCKED به‌دلیل `ERR_BLOCKED_BY_ADMINISTRATOR` هنگام باز کردن آدرس محلی در Chromium

این نتیجه مربوط به اجرای قبلی آزمون مرورگر است و پس از اصلاح Build دوباره اجرا نشده است. این ۱۹ مورد شکست قطعی برنامه نیستند؛ اما تعامل واقعی مرورگر، ورود/ثبت‌نام از UI، نمایش واکنش‌گرا و مسیرهای صفحه‌ای هنوز در این محیط تأیید نهایی نشده‌اند. باید روی Windows با Chrome یا Edge اجرا شوند.

## آزمون‌های تکمیلی

- موتور انرژی: ۱۶۲/۱۶۲
- Domain Smoke پنل مربی/ورزشکار: ۴۹/۴۹
- ۱۰ فایل تست شماتیک: ۱۰/۱۰ موفق
- تمام ۱۷ فایل JavaScript تست: ۱۷/۱۷ موفق
- بررسی syntax صفحات HTML و Service Worker، ارجاع فایل‌های manifest و تست‌های خروجی Build (`tests/check.py`): موفق
- Python compileall برای source/tools/backend: موفق
- Build کامل دوبار پیاپی: موفق

## مواردی که هنوز باید روی مرورگر واقعی بررسی شوند

1. باز شدن نقشه و انتخاب عضله در تب برنامه‌سازی مربی.
2. افزودن حرکت شماتیک و حفظ تنظیمات ست/تکرار/وزنه/استراحت.
3. ثبت زمان ست در پنل ورزشکار و انتقال زمان به خروجی موتور انرژی.
4. تایمر شناور هنگام جابه‌جایی بین تب‌ها/صفحات.
5. نمایش نقشه حرارتی پایین صفحه در هر دو نقش.
6. عملکرد در عرض‌های موبایل و دسکتاپ و بارگذاری فایل‌های حجیم شماتیک.