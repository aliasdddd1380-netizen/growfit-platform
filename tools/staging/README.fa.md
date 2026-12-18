# محیط مستقل Staging برای GrowFit

این محیط یک Codespace جداگانه با دیتابیس SQLite مستقل و خالی است. از دیتابیس Development، Production یا Backup اصلی restore/copy نمی‌کند.

## ۱) ساخت Codespace جدا

در GitHub روی شاخه `qa/integrated-phase7.1-staging` یک Codespace جدید بساز و در انتخاب Dev Container، فایل زیر را انتخاب کن:

`.devcontainer/staging/devcontainer.json`

Codespace موجود Development را به Staging تبدیل نکن. هر محیط باید Codespace جدا داشته باشد.

## ۲) مقدارهای محیط

Dev Container این موارد را تنظیم می‌کند:
- `GROWFIT_ENV=staging`
- `GROWFIT_DB_PATH=/workspaces/.growfit-staging/data/growfit-staging.sqlite3`
- `GROWFIT_STAGING_MARKER=/workspaces/.growfit-staging/data/.growfit-staging-marker`
- `GROWFIT_SIM_SECRETS=/home/vscode/.growfit-user-simulation/accounts.private.json`

مسیر دیتابیس خارج از مخزن است و فقط در Filesystem همین Codespace قرار دارد.

## ۳) ایجاد اولیه دیتابیس خالی

در ترمینال همان Codespace اجرا کن:

```bash
python tools/staging/init_database.py --confirm-empty-staging
```

این فرمان فقط یک دیتابیس جدید و خالی با Schema فعلی می‌سازد. اگر فایل دیتابیس از قبل وجود داشته باشد، اجرا متوقف می‌شود؛ هیچ فایل موجودی overwrite نمی‌شود.

## ۴) Preflight و اجرا

```bash
python tools/staging/preflight.py
bash tools/codespaces/startup.sh
```

سرور فقط وقتی شروع می‌شود که:
- متغیر محیط دقیقاً staging باشد؛
- دیتابیس و Marker هر دو خارج از مخزن و در مسیر اختصاصی staging باشند؛
- Marker در کنار دیتابیس و دارای مقدار دقیق `GROWFIT_STAGING_ONLY` باشد؛
- SQLite با حالت read-only باز شود و integrity check پاس شود؛
- Schema و جدول‌های الزامی موجود باشند.

## ۵) محدودیت‌های این مرحله

- این Staging عمداً هیچ داده Production را دریافت نمی‌کند؛ دیتابیس اولیه خالی است.
- Backup watcher محیط اصلی در Staging اجرا نمی‌شود؛ مقصد Backup مستقل هنوز باید جداگانه طراحی و پیکربندی شود.
- Codespaces جایگزین استقرار پایدار/Production نیست و با توقف یا حذف Codespace ممکن است داده محلی از دست برود.
- تا زمان تأیید Backup/Restore مستقل، اجرای بار سنگین، سناریوهای مخرب و تست ۱۰۰ کاربر مجاز نیست.
- برای تست API از HTTPS همان Codespace استفاده کن و hostname دقیق را در `GROWFIT_SIM_ALLOWED_HOSTS` قرار بده؛ Production و loopback توسط GUS رد می‌شوند.

## معیار پایان P0

کد و Preflight به‌تنهایی به معنی Staging فعال نیستند. P0 عملیاتی زمانی کامل است که Codespace مستقل ساخته شود، دیتابیس مستقل initialize شود، Preflight و `/api/v1/ready` هر دو PASS شوند و هیچ Backup/DB مشترکی با محیط دیگر نداشته باشد.
