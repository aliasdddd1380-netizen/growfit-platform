# گزارش اصلاح UTF-8 و آزمون یکپارچه GrowFit

## اصلاح اصلی

- علت خطا: در اجرای ویندوز، فایل `exercise-catalog.v1.json` با encoding پیش‌فرض سیستم (`cp1252`) خوانده می‌شد.
- اصلاح مستقیم: خواندن کاتالوگ با `read_text(encoding='utf-8')` در `tools/build_athlete_schematic_preview.py`.
- اصلاح دفاعی: `START-GROWFIT.bat` اکنون `PYTHONUTF8=1` و `PYTHONIOENCODING=utf-8` را پیش از اجرای Python تنظیم می‌کند تا پردازش‌های فرزند نیز UTF-8 باشند.
- فایل JSON و داده‌های آن دست‌کاری یا تبدیل مجدد نشده‌اند.

## نتیجه Build

- اجرای `source/build.py`: موفق، کد خروج 0.
- صفحات ساخته‌شده: `index.html`, `student.html`, `coach.html`, `form.html`, `sport.html`.
- بستهٔ حرارتی بدن: 315 حرکت، 1519 رابطهٔ قابل استفاده، 116 ناحیه SVG.
- Workspace انتخاب حرکت: 7 فایل JavaScript به‌علاوه CSS.
- 37 فایل Python از نظر Syntax/Compile بررسی شدند: همگی موفق.

## 80 بررسی پذیرش و اتصال

- تست یکپارچهٔ ساختار و اتصال: 74/74 موفق.
- تست Runtime پل تایمر: 6/6 موفق.
- مجموع این دو مجموعه: 80 بررسی موفق، صفر شکست. برخی بررسی‌های پل تایمر از نظر موضوعی با تست‌های یکپارچه هم‌پوشانی دارند؛ بنابراین این عدد 80 assertion/check است، نه 80 مسیر کامل مرورگر مستقل.

### فهرست 74 بررسی یکپارچه

- [x] 01 coach plan contains embedded schematic mount
- [x] 02 coach loads schematic stylesheet
- [x] 03 coach loads muscle-map data bundles
- [x] 04 coach loads workspace controller
- [x] 05 schematic assets are lazy-loaded by controller
- [x] 06 catalog contains 315 exercise records
- [x] 07 muscle registry contains 22 groups
- [x] 08 relation data remains explicitly draft
- [x] 09 coach picker supports any/all match modes
- [x] 10 stable schematic exercise ID is persisted
- [x] 11 selected variant ID is persisted
- [x] 12 selected filter groups are stored separately
- [x] 13 legacy m/s fields are copied from exact library entry
- [x] 14 no automatic old Back category conversion
- [x] 15 superset members can use independent muscle selection
- [x] 16 triset/giant-set target selection policy is defined
- [x] 17 giant-set extension cap is eight
- [x] 18 pre/post-exhaustion classification requires coach review
- [x] 19 student page does not mount coach schematic picker
- [x] 20 student page does not load coach workspace controller
- [x] 21 student page exposes read-only schematic trigger
- [x] 22 athlete schematic is explicitly read-only
- [x] 23 athlete schematic is rendered as a modal preview
- [x] 24 student page loads v9 per-set timer
- [x] 25 timer start is restricted to student role
- [x] 26 timer exposes a start-set action
- [x] 27 timer exposes an end-set action
- [x] 28 manual duration fallback exists
- [x] 29 active-set floating banner exists
- [x] 30 active stopwatch blocks workout completion
- [x] 31 execution mode is snapshotted on each set
- [x] 32 WOD movement mode can be configured separately
- [x] 33 seven execution mode options are defined
- [x] 34 simultaneous active set timers are blocked
- [x] 35 manual set duration is bounded to 1..7200 seconds
- [x] 36 student timer keeps old completion field d for compatibility
- [x] 37 energy engine remains version 0.15.0
- [x] 38 strength system classifies as resistance
- [x] 39 steady cardio classifies as cardio
- [x] 40 HIIT classifies as interval
- [x] 41 small-sided game classifies as sport
- [x] 42 WOD classifies as mixed
- [x] 43 pounds convert to kilograms
- [x] 44 meters convert to centimeters
- [x] 45 timeline aggregates work and rest segments
- [x] 46 overlapping segment timestamps are rejected
- [x] 47 negative duration is rejected
- [x] 48 missing body weight is reported
- [x] 49 TDEE including training blocks exercise addition
- [x] 50 unknown TDEE basis blocks addition
- [x] 51 valid explicit manual net approval is permitted
- [x] 52 missing athlete confirmation blocks net addition
- [x] 53 planned energy cannot change daily nutrition budget
- [x] 54 incomplete block coverage cannot change budget
- [x] 55 stopwatch writes energyTiming measured source
- [x] 56 manual timer writes energyTiming estimated source
- [x] 57 measured rest is copied into engine restOverrides
- [x] 58 rest override keeps measured source type
- [x] 59 timer does not silently enable energy tracking
- [x] 60 coach energy mode remains a separate movement metadata field
- [x] 61 service worker cache includes timer asset
- [x] 62 service worker cache includes schematic workspace
- [x] 63 backend serves timer asset
- [x] 64 backend serves CSS with text/css MIME type
- [x] 65 regular build invokes integrated feature builder
- [x] 66 integrated builder refuses mismatched coach insertion anchor
- [x] 67 schematic preserves legacy exercise categories
- [x] 68 heat-map bundle labels its source as internal draft
- [x] 69 heat-map effective-set weights are primary=1 secondary=.5 stabilizer=.25
- [x] 70 energy engine file is preserved from Phase 7.1 base
- [x] 71 nutrition manual-approval guard remains in student app
- [x] 72 coach energy accounting and nutrition approval remain present
- [x] 73 athlete schematic catalog is decoded explicitly as UTF-8
- [x] 74 integration build is safe for an already-integrated coach and athlete page

### 6 بررسی Runtime تایمر

- [x] timer API is installed on the GrowFit action object
- [x] start set records stopwatch start and execution snapshot
- [x] second concurrent set is rejected
- [x] end set writes measured energyTiming in engine schema
- [x] starting next set closes previous rest into measured restOverrides
- [x] manual timing writes estimated energyTiming and does not claim measurement

## رگرسیون‌های تکمیلی

- 17/17 فایل آزمون JavaScript با Node.js بدون خطای خروج اجرا شدند.
- موتور انرژی: 162/162 تست موفق.
- تست‌های هوازی، مقاومتی، وزن بدن، دویدن/پیاده‌روی، دوچرخه، تناوبی، ورزشی و WOD در مجموعه‌های اختصاصی موفق بودند.
- تست‌های پنل مربی/ورزشکار و ورود نیز موفق بودند.
- `tests/check.py`: کد خروج 0.

## محدودیت آزمون

- آزمون تعاملی واقعی Chrome/Edge روی رایانهٔ ویندوز کاربر از این محیط قابل انجام نیست؛ باید پس از اجرا روی ویندوز، ورود مربی/ورزشکار، انتخاب حرکت، شروع/پایان ست، استراحت و مشاهدهٔ نتیجهٔ انرژی در مرورگر بررسی شود.
- موفقیت Build و تست‌های منطقی، جایگزین تست دستی حساب‌های واقعی و بررسی مرورگر نیست.

## روش اجرای نسخهٔ اصلاح‌شده

1. ZIP جدید را در یک پوشهٔ کاملاً تازه و خالی استخراج کنید؛ روی پوشهٔ قبلی Extract/Overwrite نکنید.
2. مسیر فایل را کنترل کنید: `tools/build_athlete_schematic_preview.py` باید در خط خواندن کاتالوگ `read_text(encoding='utf-8')` داشته باشد.
3. `START-GROWFIT.bat` را اجرا کنید.
4. اگر خطا باقی بود، کل traceback جدید را ارسال کنید؛ این نسخه باید دیگر خطای `cp1252` را در همین فایل ندهد.

**وضعیت انتشار:** هیچ Commit یا Push به GitHub انجام نشده است.