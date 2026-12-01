# GrowFit 4.6.4 --- Phase 4.2

## Model Registry و پیاده‌سازی محدود مدل‌های انرژی مقاومتی

**نسخه برنامه:** 4.6.4\
**نسخه هسته انرژی:** 0.5.0\
**مبنای کد:** بسته کامل Phase 3.3\
**وضعیت:** پیاده‌سازی هسته و تست‌ها تکمیل؛ بدون اتصال UI، API یا تغذیه\
**دامنه:** Model Registry، مدل محدود Lytle 2019 و مدل‌های MET مقاومتی
Compendium 2024

------------------------------------------------------------------------

## 1. خلاصه تحویل

در فاز ۴.۲، موتور انرژی از حالت «آماده‌سازی داده بدون مدل» به مرحله‌ای
رسیده که دو مسیر محاسباتی محدود و نسخه‌دار را در اختیار دارد:

1.  **Lytle 2019:** رگرسیون Net برای یک جلسه تمام‌بدن با پروتکل بسیار
    مشخص؛ فقط در صورت احراز تمام شروط.
2.  **Compendium MET:** تخمین Gross و Net با کد فعالیت صریح و زمان کامل
    فعالیت، با سطح اطمینان پایین و محدودیت‌های اعلام‌شده.

مدل وزن بدن Nakagata 2022 در Registry با وضعیت `research_only` باقی
مانده و هنوز هیچ ضریب عمومی از آن اجرا نمی‌شود.

این فاز به معنی فعال‌شدن محاسبه خودکار در پنل‌ها نیست. توابع مدل در هسته
مشترک پیاده‌سازی شده‌اند، اما `prepare()` همچنان validation-only است و
هنوز هیچ UI، API یا تغذیه‌ای آن‌ها را فراخوانی نمی‌کند.

------------------------------------------------------------------------

## 2. تغییرات کد

فایل اصلی:

`source/src/exercise-energy-engine.js`

نسخه هسته از `0.4.0` به `0.5.0` ارتقا یافت.

### APIهای جدید

-   `getModelRegistry()`
-   `getModel(modelId)`
-   `assessLytleEligibility(input)`
-   `estimateLytle2019(input)`
-   `estimateCompendiumResistance(input)`
-   `estimateResistance(input)`

### قابلیت‌های جدید

-   Registry مستقل مدل‌ها و نسخه‌ها
-   وضعیت انتشار هر مدل (`restricted` / `research_only`)
-   جمعیت و محدوده اعتبار هر مدل
-   فهرست ورودی‌های اجباری
-   ثبت DOI و محدودیت‌های شناخته‌شده
-   ارزیابی شرایط اجرای Lytle پیش از محاسبه
-   انتخاب کد MET فقط با کد صریح و تأییدشده
-   مسیر fallback محدود از Lytle به MET
-   خروجی Gross و Net مستقل در مدل MET
-   خروجی Net-only در مدل Lytle
-   جلوگیری از تولید بازه اطمینان ساختگی
-   جلوگیری از افزودن EPOC بدون مدل مستقل
-   عدم اتصال به TDEE یا هدف تغذیه

------------------------------------------------------------------------

## 3. Model Registry

چهار رکورد مدل تعریف شده است:

  --------------------------------------------------------------------------------------------------
  Model ID                                                    نسخه وضعیت            خروجی
  ------------------------------------------ --------------------- ---------------- ----------------
  `resistance_lytle_2019_total_bout`                         1.0.0 restricted       Net کل جلسه

  `resistance_compendium_2024_adult`                         1.0.0 restricted       Gross و Net
                                                                                    فعالیت

  `resistance_compendium_2024_older_adult`                   1.0.0 restricted       Gross و Net
                                                                                    فعالیت

  `bodyweight_dfam_2022_research`                            0.1.0 research_only    غیرفعال
  --------------------------------------------------------------------------------------------------

`getModelRegistry()` و `getModel()` کپی دفاعی برمی‌گردانند تا مصرف‌کننده
نتواند Registry داخلی را با تغییر یک آبجکت دست‌کاری کند.

------------------------------------------------------------------------

## 4. مدل Lytle 2019

### 4.1. محدوده مدل

این مدل فقط برای پیش‌بینی Net kcal کل جلسه مقاومتی تمام‌بدن مطابق پروتکل
مطالعه طراحی شده است.

معادله:

``` text
Net kcal =
  0.874 × heightCm
  - 0.596 × ageYears
  - 1.016 × fatMassKg
  + 1.638 × leanMassKg
  + 2.461 × (totalVolumeKg × 10^-3)
  - 110.742
```

شاخص‌های گزارش‌شده مطالعه:

-   R² = 0.773
-   SEE = 28.5 kcal

SEE به‌عنوان بازه اطمینان یا محدوده ۹۵٪ نمایش داده نمی‌شود.

### 4.2. شروط اجباری Eligibility

مدل فقط در صورت احراز تمام موارد زیر قابل اجراست:

**ورزشکار و ترکیب بدنی** - سن ۲۰ تا ۵۸ سال - قد و وزن معتبر - ترکیب بدنی
DEXA - scope اندازه‌گیری `whole_body` - منشأ ترکیب بدنی `measured` - Fat
Mass و Lean Mass معتبر - تاریخ اندازه‌گیری ترکیب بدنی

**پروتکل و تجهیزات** - خانواده فعالیت `resistance` - جلسه واقعی و محاسبه
انرژی فعال - تجهیزات `keiser_pneumatic` - پروتکل صریح
`lytle_2019_total_body` - تأیید پروتکل توسط کاربر/مربی - تأیید جداگانه
زمان‌بندی شروع ست‌ها با فاصله دو دقیقه

**هفت حرکت و ترتیب دقیق** 1. `leg_press` 2. `chest_press` 3. `leg_curl`
4. `lat_pulldown` 5. `leg_extension` 6. `triceps_pushdown` 7.
`biceps_curl`

**ست‌ها برای هر حرکت** - یک Warm-up set با ۶۰٪ 1RM - دو یا سه Working set
با ۷۰٪ 1RM - ۸ تا ۱۲ تکرار در Working setها - بار واقعی ثبت‌شده یا
گزارش‌شده، نه بار صرفاً تجویزشده - مدت اجرای ست و استراحت بین ست‌ها برای
بررسی پروتکل - برای هر ست، وضعیت تکمیل‌شده

**محدوده نمونه مشاهده‌شده در مطالعه** - قد: ۱۵۴٫۹ تا ۱۹۳ سانتی‌متر - وزن:
۵۴٫۵ تا ۱۳۰٫۶ کیلوگرم - Fat Mass: ۶ تا ۵۳٫۵ کیلوگرم - Lean Mass: ۳۲٫۱ تا
۷۸٫۲ کیلوگرم

مقادیر خارج از محدوده مشاهده‌شده به‌عنوان extrapolation رد می‌شوند.

### 4.3. حجم تمرین

حجم کل از مجموع موارد زیر محاسبه می‌شود:

`Σ(externalLoadKg × repetitions)`

در نسخه فعلی، ست‌های Warm-up ثبت‌شده نیز در مجموع حجم لحاظ می‌شوند. این فرض
در خروجی به‌صورت assumption ثبت می‌شود تا در بازبینی پژوهشی بعدی قابل
اصلاح باشد.

### 4.4. خروجی

-   `grossKcal: null`
-   `netKcal`: مقدار معادله
-   `range: null`
-   `confidence: low`
-   `dataQuality: partial`
-   `epocKcal: null`
-   `estimateScope: total_resistance_bout_net_only`

هیچ کالری برای تک‌تک ست‌ها از معادله کل جلسه استخراج نمی‌شود.

------------------------------------------------------------------------

## 5. مدل MET --- Adult Compendium 2024

جمعیت مجاز: بزرگسالان ۱۹ تا ۵۹ سال.

کدهای پیاده‌سازی‌شده:

  کد        MET توصیف
  ------- ----- -------------------------------------------------
  02050     6.0 وزنه‌برداری/بدنسازی با تلاش شدید
  02052     5.0 اسکوات و ددلیفت، آهسته یا انفجاری
  02054     3.5 چند حرکت مقاومتی، ۸ تا ۱۵ تکرار با مقاومت متغیر
  02055     5.8 تمرین مقاومتی سیرکیت، سوپرست متقابل و PHA
  02056     3.0 تمرین مقاومتی وزن بدن، عمومی
  02057     6.5 تمرین مقاومتی وزن بدن، شدت بالا

کد باید صریحاً انتخاب و تطابق توصیف آن تأیید شود. موتور از نام حرکت، عضله
یا Legacy system code کد MET حدس نمی‌زند.

------------------------------------------------------------------------

## 6. مدل MET --- Older Adult Compendium

جمعیت مجاز: ۶۰ سال و بالاتر.

در این مرجع، مبنای محاسبه `2.7 ml/kg/min` است، نه ۳٫۵.

کدهای پیاده‌سازی‌شده:

  کد          MET60+ توصیف
  --------- -------- -------------------------------------------------
  0205160        3.0 تمرین مقاومتی با وزنه، اسکوات، تلاش سبک
  0205360        2.3 تمرین مقاومتی عمومی، تلاش سبک
  0205460        4.3 چند حرکت مقاومتی، ۸ تا ۱۵ تکرار با مقاومت متغیر

کدهای Adult برای افراد ۶۰ سال به بالا قابل استفاده نیستند و کدهای Older
Adult نیز برای سن پایین‌تر از ۶۰ پذیرفته نمی‌شوند.

برای افراد زیر ۱۹ سال، هیچ‌یک از این دو Compendium در این فاز استفاده
نمی‌شود.

------------------------------------------------------------------------

## 7. فرمول و Scope مدل MET

برای Adult:

``` text
Gross kcal =
  MET × 3.5 × bodyMassKg / 200 × durationMinutes

Net kcal =
  (MET - 1) × 3.5 × bodyMassKg / 200 × durationMinutes
```

برای Older Adult:

``` text
Gross kcal =
  MET60 × 2.7 × bodyMassKg / 200 × durationMinutes

Net kcal =
  (MET60 - 1) × 2.7 × bodyMassKg / 200 × durationMinutes
```

### Scope زمانی

در این پیاده‌سازی، مدت فعالیت مقاومتی شامل این موارد است:

-   Segmentهای `work`
-   Segmentهای `passive_rest` ثبت‌شده بین ست‌ها

این موارد وارد محاسبه نمی‌شوند:

-   Pause
-   Warm-up
-   Cooldown
-   Active Recovery
-   Mixed Activity / WOD

این Scope یک تصمیم مدل‌سازی صریح است: مقدار MET به کل بازه فعالیت مقاومتی
ثبت‌شده اعمال می‌شود، نه فقط ثانیه‌های انقباض عضله. این کار با معنای
فعالیت‌محور MET سازگارتر از اعمال مقدار MET به زمان کوتاه اجرای ست
به‌تنهایی است، اما هنوز اعتبارسنجی اختصاصی GrowFit ندارد.

مدل MET فقط وقتی اجرا می‌شود که `estimatedTimingCoverage` یا
`timingCoverage` برابر `complete` باشد و مدت کار و استراحت موردنیاز
موجود باشند.

### خروجی MET

-   `grossKcal` و `netKcal` مستقل
-   `range: null`
-   `confidence: low`
-   `dataQuality: partial`
-   `epocKcal: null`
-   هشدار درباره جمعیتی بودن MET و پوشش ناقص سهم بی‌هوازی/ریکاوری فردی

------------------------------------------------------------------------

## 8. سیاست انتخاب مدل

تابع `estimateResistance(input)`:

1.  خانواده فعالیت را بررسی می‌کند.
2.  در صورت احراز تمام شروط، مدل Lytle را انتخاب می‌کند.
3.  اگر Lytle واجد شرایط نباشد و کد Compendium صریح و تأییدشده موجود
    باشد، مدل MET متناسب با سن را بررسی می‌کند.
4.  اگر هیچ مدل واجد شرایطی وجود نداشته باشد، `insufficient_data` یا
    `unsupported_activity` برمی‌گرداند.
5.  دلیل رد مدل اول در `fallbackFrom` نگهداری می‌شود.

هیچ مدل از روی نام حرکت یا عضله به‌طور خودکار انتخاب نمی‌شود.

------------------------------------------------------------------------

## 9. نمونه ورودی Canonical

``` json
{
  "athlete": {
    "ageYears": 31,
    "heightCm": 178,
    "weightKg": 82,
    "bodyComposition": {
      "method": "DEXA",
      "measurementScope": "whole_body",
      "sourceType": "measured",
      "fatMassKg": 18,
      "leanMassKg": 60,
      "measuredAt": "2026-10-01"
    }
  },
  "session": {
    "energyTrackingEnabled": true,
    "plannedOrActual": "actual"
  },
  "activity": {
    "activityFamily": "resistance",
    "plannedOrActual": "actual",
    "equipment": "keiser_pneumatic",
    "protocolId": "lytle_2019_total_body",
    "protocolVerified": true,
    "protocolTimingVerified": true,
    "protocolVerifiedBy": "coach"
  },
  "activities": [
    {
      "exerciseCode": "leg_press",
      "oneRmKg": 100,
      "sets": [
        {
          "role": "warmup",
          "completed": true,
          "repetitions": 10,
          "externalLoadKg": 60,
          "sourceType": "user_reported",
          "durationSeconds": 30,
          "restAfterSeconds": 90
        }
      ]
    }
  ]
}
```

نمونه بالا فقط بخش اول یک ورودی Lytle را نشان می‌دهد؛ برای Eligibility
واقعی باید هر هفت حرکت، تعداد ست‌ها و همه فیلدهای لازم موجود باشند.

------------------------------------------------------------------------

## 10. مرزهای فاز ۴.۲

موارد زیر عمداً انجام نشده‌اند:

-   اتصال مدل‌ها به `prepare()` یا محاسبه خودکار همه فعالیت‌ها
-   اتصال به UI ورزشکار یا مربی
-   تغییر فرم ثبت زمان و استراحت
-   تغییر دیتابیس یا migration
-   تغییر API Backend
-   افزودن کالری به TDEE یا هدف روزانه
-   محاسبه EPOC
-   مدل کالری مستقل برای هر ست
-   فعال‌کردن مدل پژوهشی وزن بدن
-   استفاده از HR به‌عنوان ضریب کالری تمرین مقاومتی

توابع مدل فقط از طریق API صریح هسته قابل فراخوانی‌اند.

------------------------------------------------------------------------

## 11. تست‌ها و QA

نتایج اجرای این نسخه:

  آزمون                                  نتیجه
  ---------------------------------- ---------
  Exercise Energy Engine               109/109
  Phase 3 Manual Estimate UI Smoke       17/17
  Domain Smoke                           33/33
  Backend pytest                         77/77
  Build هر دو پنل                         موفق
  JavaScript Syntax و Manifest            موفق

Build برنامه با Exit Code صفر انجام شد. محیط ساخت یک هشدار داخلی
Spreadsheet Runtime Warmup ثبت کرد، اما مانع Build یا تست‌های برنامه نشد.

تست Browser واقعی در این مرحله انجام نشده است؛ Domain Smoke با DOM stub
اجرا شده و جایگزین تست تعاملی مرورگر نیست.

------------------------------------------------------------------------

## 12. منابع

1.  Lytle JR, Kravits DM, Martin SE, Green JS, Crouse SF, Lambert BS.
    (2019). *Predicting Energy Expenditure of an Acute Resistance
    Exercise Bout in Men and Women.* Medicine & Science in Sports &
    Exercise, 51(7), 1532--1537. DOI: `10.1249/MSS.0000000000001925`.\
    https://doi.org/10.1249/MSS.0000000000001925

2.  Herrmann SD, Willis EA, Ainsworth BE, et al. (2024). *2024 Adult
    Compendium of Physical Activities: A third update of the energy
    costs of human activities.* Journal of Sport and Health Science,
    13(1), 6--12. DOI: `10.1016/j.jshs.2023.10.010`.\
    https://doi.org/10.1016/j.jshs.2023.10.010

3.  Willis EA, Herrmann SD, Hastert M, et al. (2024). *Older Adult
    Compendium of Physical Activities: Energy costs of human activities
    in adults aged 60 and older.* Journal of Sport and Health Science,
    13(1), 13--17. DOI: `10.1016/j.jshs.2023.10.007`.\
    https://doi.org/10.1016/j.jshs.2023.10.007

4.  Nakagata T, Yamada Y, Naito H. (2022). *Estimating Energy Cost of
    Body Weight Resistance Exercise Using a Multistage Exercise Test.*
    Journal of Strength and Conditioning Research, 36(5), 1290--1296.
    DOI: `10.1519/JSC.0000000000003622`.\
    https://doi.org/10.1519/JSC.0000000000003622

------------------------------------------------------------------------

## 13. وضعیت نهایی

**فاز ۴.۲ از نظر هسته محاسباتی و تست‌های واحد تکمیل است.**

پیش از استفاده در محصول، مرحله بعد باید داده‌های واقعی GrowFit را به
ورودی Canonical مدل‌ها متصل کند و سپس در فاز ۴.۳ اعتبارسنجی مستقل و تست
سناریوهای واقعی انجام شود.

تا آن زمان، خروجی این دو مدل در هیچ هدف کالری یا برنامه تغذیه‌ای به‌صورت
خودکار مصرف نمی‌شود.
