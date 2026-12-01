# فاز سوم — استانداردسازی کتابخانه تمرین GrowFit

## وضعیت
`draft_not_runtime_active` — داده‌های استاندارد آماده بازبینی‌اند، اما هنوز به UI، برنامه‌ساز یا دیتابیس متصل نشده‌اند.

## استخراج منبع
- `source/src/base-coach.html`: ۲۳۴ رکورد
- `source/src/train-x.js`: ۸۱ رکورد
- مجموع: ۳۱۵ رکورد واقعی از مسیر Build

## خروجی‌ها
- `exercise-catalog.v1.json`: ۳۱۵ حرکت با شناسه‌های پایدار `ex_<UUID>`.
- `exercise-review-queue.v1.json`: صف بازبینی همه حرکات.
- `exercise-muscle-relations.v1.json`: فعلاً خالی؛ هیچ نگاشت خودکاری ساخته نشده است.
- `exercise.schema.v1.1.json`: قرارداد افزایشی رکورد حرکت؛ schema قبلی v1 حفظ شده است.
- `exercise-catalog.schema.v1.json`: قرارداد ظرف کتابخانه.
- `exercise-muscle-relations.schema.v1.json` و `exercise-review-queue.schema.v1.json`: قرارداد روابط و صف بازبینی.
- `exercise-muscle-relation.schema.v1.1.json`: نقش‌های فعال‌سازی را از هدف کششی تفکیک می‌کند.
- `review-batch-01-back-category.md`: نخستین بسته بازبینی برای دسته مبهم «پشت».
- `exercise-review-queue.csv`: خروجی مناسب بازبینی جدولی.
- `catalog-import-report.v1.json`: آمار استخراج و کنترل داده.

## تصمیم‌های حفاظت داده
1. نام‌ها، دسته اصلی و کمکی قدیمی، برچسب کتابخانه، توضیح قدیمی و محل منبع حفظ شده‌اند.
2. شناسه‌های جدید UUID هستند و از نام یا ترتیب آرایه ساخته نشده‌اند.
3. نام تکراری «شنا» دو رکورد جدا باقی مانده است؛ ادغام نشده‌اند.
4. «کل بدن» فقط نامزد `exerciseScope.full_body` است؛ تا بازبینی فعال نمی‌شود و به معنای Full Body بودن جلسه نیست.
5. هیچ عضله اصلی/کمکی/تثبیت‌کننده از روی دسته قدیمی به‌صورت خودکار ثبت نشده است.
6. دسته قدیمی «پشت» برای هر حرکت به‌صورت مستقل بازبینی می‌شود.
7. توضیحات قدیمی در `legacyDescription` نگهداری می‌شوند و بدون بازبینی به‌عنوان دستور اجرای تأییدشده نمایش داده نمی‌شوند.
8. همه رکوردها و روابط جدید `pending` هستند؛ هیچ‌کدام `verified` نیستند.

## نکته مدل‌سازی
حرکات کششی نباید با نقش‌های فعال‌سازی `primary/secondary/stabilizer` اشتباه شوند. Schema رابطه v1.1 نوع رابطه را با `activation` یا `stretch_target` مشخص می‌کند؛ برای `stretch_target` نقش فعال‌سازی ثبت نمی‌شود.

## اعتبارسنجی
از ریشه پروژه:

```bash
python tools/validate_exercise_catalog_phase3.py
python -m unittest tests.test_exercise_catalog_phase3 -v
```

## محدوده این فاز
فقط استانداردسازی داده و آماده‌سازی صف بازبینی است. هیچ تغییر runtime، migration دیتابیس، تغییر localStorage، ویرایش `dist` یا اتصال به پنل‌ها انجام نشده است.
