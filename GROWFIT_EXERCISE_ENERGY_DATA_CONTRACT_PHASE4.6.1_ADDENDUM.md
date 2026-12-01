# الحاقیه قرارداد داده فاز ۴.۶.۱

نسخه هسته: `0.9.0`.

## ورودی ACSM تردمیل
- `athlete.weightKg`, `athlete.ageYears`
- `activity.activityFamily = cardio`
- `activity.activityMode = walking | running`
- `activity.method = acsm_treadmill`
- `activity.surface = treadmill`
- `activity.steadyState = true`
- `activity.speedMPerMin` یا `activity.speedKph`
- `activity.speedSourceType`
- `activity.gradeFraction` یا `activity.gradePercent`
- `activity.gradeSourceType`
- `session.energyTrackingEnabled = true`
- `session.completed = true`, `session.plannedOrActual = actual`
- `session.durationSeconds`, `session.durationSourceType`
- `session.pausedDurationSeconds` باید صفر یا خالی باشد.

## ورودی Compendium فضای باز
- `activity.activityFamily = cardio`
- `activity.activityMode = walking | running | hiking`
- `activity.method = compendium_2024`
- `activity.compendiumCode`, `compendiumCodeSource`, `compendiumMatchVerified = true`
- `session.durationSeconds` مدت فعال حرکت است و توقف‌ها را شامل نمی‌شود.
- جلسه باید واقعی، تکمیل‌شده و ثبت انرژی فعال داشته باشد.

## API
`estimateWalkingRunning(input)` فقط با انتخاب صریح روش اجرا می‌شود. هیچ auto-routing، UI، API backend، migration یا اتصال تغذیه اضافه نشده است.

کدهای Compendium محدود به جدول گزارش `PHASE-04.6.1-WALKING-RUNNING-REPORT.md` هستند. کد نامتناسب با سن یا activityMode رد می‌شود. Gross و Net برگردانده می‌شوند؛ `range` و `epocKcal` همچنان null هستند.
