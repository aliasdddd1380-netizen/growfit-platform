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


## ۶) پشتیبان‌گیری مستقل Staging

Staging از همان موتور رمزگذاری‌شده GrowFit استفاده می‌کند، اما با **کلید جداگانه** و شاخه مستقل `backup/staging-automatic`. در محیط Staging موتور اجازه استفاده از کلید Development یا شاخه `backup/automatic` را نمی‌دهد. دیتابیس Staging از مسیر اختصاصی خودش snapshot می‌شود؛ دیتابیس فعال هرگز مقصد Restore مستقیم نیست.

### راه‌اندازی یک‌باره (فقط مالک Codespace)

۱. در GitHub به مسیر `Settings → Secrets and variables → Codespaces` برو و یک Repository Secret با نام دقیق `GROWFIT_STAGING_BACKUP_KEY` بساز. مقدار آن باید یک کلید Fernet جدید و مستقل باشد. برای ساخت کلید، در Codespace اجرا کن:

```bash
python tools/backup/growfit_backup.py keygen
```

خروجی را فقط در فرم Secret وارد کن؛ آن را در چت، فایل، Git یا لاگ قرار نده. پس از افزودن Secret، Codespace را restart کن.

۲. در ترمینال Codespace Staging اجرا کن تا متغیرهای مقصد و کلید در همان نشست تنظیم شوند و Writer فقط برای همین Codespace و دیتابیس مجاز شود:

```bash
export GROWFIT_BACKUP_KEY="$GROWFIT_STAGING_BACKUP_KEY"
export GROWFIT_BACKUP_BRANCH="backup/staging-automatic"
python tools/staging/preflight.py
python tools/backup/growfit_backup.py authorize-writer --codespace "$CODESPACE_NAME"
```

این فرمان هیچ Restore یا overwrite انجام نمی‌دهد. اگر شاخه از قبل Backup داشته باشد، آن را با کلید Staging بررسی می‌کند و در صورت عدم تطابق متوقف می‌شود.

۳. اولین نسخه رمزگذاری‌شده را بساز و از راه دور رمزگشایی/اعتبارسنجی کن:

```bash
python tools/backup/growfit_backup.py backup --reason staging-initial --force
python tools/backup/growfit_backup.py verify
python tools/backup/growfit_backup.py status
```

۴. Watcher مستقل را راه‌اندازی کن:

```bash
bash tools/staging/start-backup-watcher.sh
```

از این پس startup Codespace نیز فقط در صورت وجود Secret و Writer marker معتبر، همین Watcher را بالا می‌آورد. در غیر این صورت سرور Staging بالا می‌آید اما هشدار صریح ثبت می‌شود؛ هیچ مجوزی خودکار صادر نمی‌شود.

### بازیابی آزمایشی بدون تغییر دیتابیس فعال

برای آزمایش Restore، مقصدی تازه و خارج از مخزن انتخاب کن:

```bash
python tools/backup/growfit_backup.py verify
python tools/backup/growfit_backup.py restore --destination /workspaces/growfit-staging-restore-drill
```

Restore در مقصد غیرخالی متوقف می‌شود، مسیرهای ناامن را رد می‌کند، صحت SQLite را بررسی و Sessionها و Reset Tokenهای بازیابی‌شده را باطل می‌کند. این دستور دیتابیس فعال Staging را جایگزین نمی‌کند. پس از تست، دیتابیس بازیابی‌شده را فقط به‌عنوان snapshot بررسی کن؛ آن را به مسیر فعال منتقل نکن.

**محدودیت:** تا زمانی که Secret جداگانه اضافه نشده، اولین Backup آپلود و Verify نشده و Watcher در لاگ فعال دیده نشده، Backup مستقل Staging عملیاتی محسوب نمی‌شود. این تنظیم دستی عمداً به مالک Codespace واگذار شده است.
