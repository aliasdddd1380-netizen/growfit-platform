# الحاقیه قرارداد داده GrowFit — فاز ۶.۱

## حسابداری انرژی و تأیید دستی در تغذیه

تنظیمات `energyAccounting` در پروفایل صادرشده برای شاگرد ذخیره می‌شود:

```json
{
  "energyAccounting": {
    "tdeeBasis": "unknown",
    "activityFactorIncludesStructuredTraining": null,
    "exerciseEnergyPolicy": "not_configured",
    "automaticExerciseAdditionAllowed": false,
    "manualApprovalRequired": true
  }
}
```

### مقادیر

- `tdeeBasis`: `unknown`، `includes_structured_training` یا `excludes_structured_training`
- `exerciseEnergyPolicy`: `not_configured`، `do_not_add` یا `add_net`
- `activityFactorIncludesStructuredTraining`: `true`، `false` یا `null`

### قانون پیش‌فرض

پرونده‌های قدیمی یا فاقد این تنظیمات باید `unknown` شوند. در این حالت، انرژی تمرین فقط جداگانه نمایش داده می‌شود و به بودجه روزانه اضافه نمی‌شود.

### قانون افزودن دستی

فقط وقتی `tdeeBasis=excludes_structured_training` و `exerciseEnergyPolicy=add_net` باشد، شاگرد می‌تواند انرژی خالص یک جلسه واقعی را پس از تأیید دستی به بودجه همان روز اضافه کند.

Guard شرایط زیر را بررسی می‌کند:

- `scope=actual`
- `status=estimated`
- `estimatedBlocks=totalBlocks` و `totalBlocks > 0`
- `netKcal` عددی و مثبت
- تأیید صریح شاگرد
- وجود هدف پایه کالری معتبر در پنل

`automaticExerciseAdditionAllowed` در این فاز همیشه `false` است.

### ذخیره تأیید

تأیید در `dietLog[date].exerciseEnergyAdjustments[sessionKey]` ذخیره می‌شود. فیلد `signature` با داده‌های جلسه، مدل، انتخاب فعالیت، زمان‌ها و پروفایل ورزشکار ساخته می‌شود. اگر ورودی‌های جلسه تغییر کنند، تأیید قبلی دیگر معتبر نیست.

در فایل گزارش صادرشده، هر `energySummary` همراه با `energySummarySignature` منتقل می‌شود. پنل مربی فقط تأییدهایی را نمایش می‌دهد که امضای ذخیره‌شده و امضای گزارش با هم برابر باشند.

### اثر بر تغذیه

- فقط Net kcal همان جلسه به بودجه همان روز اضافه می‌شود.
- Gross kcal اضافه نمی‌شود.
- هدف پایه کالری، ماکروها و وعده‌های برنامه‌ریزی‌شده تغییر نمی‌کنند.
- هیچ Migration دیتابیس یا تغییر Backend API لازم نیست.
