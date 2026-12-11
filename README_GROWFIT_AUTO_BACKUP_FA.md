# سامانه پشتیبان‌گیری خودکار GrowFit

## هدف

این سامانه از سورس کامل پروژه و یک Snapshot سازگار SQLite پشتیبان رمزنگاری‌شده می‌سازد و آن را روی شاخه مستقل backup/automatic در مخزن خصوصی GitHub نگه می‌دارد. فایل بکاپ داخل Codespace یا پورت 8010 ذخیره نمی‌شود؛ بنابراین با بسته‌شدن پورت یا خاموش‌شدن Codespace از بین نمی‌رود.

## معماری و رفتار

- پایش تغییرات فایل‌های پروژه با فاصله ۱۰ ثانیه.
- پس از ۴۵ ثانیه سکون فایل‌ها، یک Snapshot کامل ساخته می‌شود تا تغییرات پشت‌سرهم در یک بکاپ جمع شوند.
- پس از هر Commit، Merge، Checkout و Rewrite در Git، یک بکاپ پس‌زمینه درخواست می‌شود.
- هنگام شروع هر Codespace یک بکاپ اولیه/تطبیقی بررسی می‌شود.
- هر ۳۰ دقیقه یک بررسی پشتیبان‌گیری دوره‌ای انجام می‌شود.
- هنگام دریافت SIGTERM/SIGINT، اگر تغییر ذخیره‌نشده‌ای وجود داشته باشد، یک تلاش نهایی انجام می‌شود. این تلاش در خاموشی اجباری یا قطع ناگهانی شبکه تضمین‌شده نیست.
- SQLite با API داخلی Connection.backup() کپی می‌شود تا وضعیت WAL نیز به‌شکل سازگار Snapshot شود.
- آرشیو کامل با Fernet رمزنگاری و سپس به GitHub ارسال می‌شود.
- به‌صورت پیش‌فرض ۷ Snapshot رمزنگاری‌شده نگهداری می‌شود (قابل تنظیم تا ۱۴). شاخه بکاپ فقط یک Commit جاری دارد و با --force-with-lease به‌روزرسانی می‌شود؛ این شاخه را برای توسعه کد استفاده نکنید.
- بکاپ بدون کلید معتبر یا بدون دیتابیس معتبر ارسال نمی‌شود. هیچ‌گاه نسخه بدون رمزنگاری روی GitHub قرار نمی‌گیرد.

## تنظیم یک‌باره کلید رمزنگاری

۱. در Codespace اصلی، از ریشه مخزن اجرا کنید:

    python tools/backup/growfit_backup.py keygen

۲. کلید تولیدشده را فقط در یک Password Manager امن نگهداری کنید و آن را در چت، Git، فایل پروژه یا لاگ قرار ندهید.

۳. در GitHub به مسیر زیر بروید:

    Repository → Settings → Secrets and variables → Codespaces → New repository secret

نام Secret باید دقیقاً این باشد:

    GROWFIT_BACKUP_KEY

مقدار Secret همان کلید تولیدشده است. دسترسی Repository را برای Codespaceهای این مخزن فعال کنید.

۴. Codespace را Stop و دوباره Start کنید تا Secret به محیط تزریق شود. کلید را در هر Codespace جدید دوباره تولید نکنید؛ همان کلید قبلی لازم است تا بکاپ‌های قبلی قابل رمزگشایی باشند.

۵. توجه: اگر کلید گم شود، بکاپ‌های رمزنگاری‌شده قابل بازیابی نیستند. یک نسخه امن و آفلاین از کلید نگه دارید.

## تعیین Codespace مجاز برای ارسال بکاپ

برای جلوگیری از جایگزینی بکاپ معتبر با دیتابیس خالی در Codespace جدید، هر محیط پیش از ارسال بکاپ باید جداگانه توسط مالک مجاز شود. این مجوز در Git metadata محلی ذخیره می‌شود و به GitHub یا آرشیو بکاپ منتقل نمی‌شود. داشتن Secret به تنهایی مجوز ارسال نیست.

فقط در Codespace اصلی که وجود و سلامت دیتابیس واقعی آن را بررسی کرده‌اید:

    python tools/backup/growfit_backup.py authorize-writer --codespace "$CODESPACE_NAME"
    python tools/backup/growfit_backup.py writer-check
    bash tools/backup/start-watcher.sh

در Codespace جدید ابتدا بکاپ را با verify و restore در پوشه مستقل بررسی کنید؛ پس از انتقال کنترل‌شده دیتابیس و سورس معتبر، توقف Watcher در محیط قبلی و بررسی مسیر دیتابیس جدید، محیط جدید را مجاز کنید. هرگز دیتابیس تازه و خالی را مجاز نکنید. این محافظ محلی است و جایگزین محدودیت دسترسی GitHub یا قفل سراسری بین چند نویسنده نیست.

## اولین بکاپ و کنترل سلامت

پس از تنظیم Secret و شروع مجدد Codespace:

    python tools/backup/growfit_backup.py backup --reason initial
    python tools/backup/growfit_backup.py status
    python tools/backup/growfit_backup.py verify

خروجی status باید شاخه backup/automatic و تعداد Snapshotهای نگهداری‌شده را نشان دهد. verify آخرین آرشیو را دانلود، رمزگشایی و سلامت SQLite را بررسی می‌کند.

## اجرای خودکار

فایل .devcontainer/devcontainer.json، اسکریپت tools/backup/start-watcher.sh را در postStartCommand اجرا می‌کند. این اسکریپت:

- Git hooks را فعال می‌کند.
- اگر Secret تنظیم نشده باشد، هشدار می‌دهد و بکاپ plaintext تولید نمی‌کند.
- اگر Secret موجود باشد، Watcher را در پس‌زمینه اجرا می‌کند.

لاگ‌ها:

    /tmp/growfit-backup-watcher.log
    /tmp/growfit-backup-hooks.log

برای شروع دستی:

    bash tools/backup/start-watcher.sh

برای بکاپ دستی اجباری، حتی اگر Fingerprint تغییر نکرده باشد:

    python tools/backup/growfit_backup.py backup --reason manual --force

## بازیابی در Codespace جدید

ابتدا مخزن را Clone کنید و همان Secret را در Codespaces فعال کنید. سپس از ریشه مخزن اجرا کنید:

    python tools/backup/growfit_backup.py status
    python tools/backup/growfit_backup.py verify
    python tools/backup/growfit_backup.py restore --destination /workspaces/growfit-restored

Restore در یک پوشه جدید انجام می‌شود و فایل‌های Codespace فعلی را بازنویسی نمی‌کند. پس از بررسی محتوا، در صورت نیاز سورس و دیتابیس را به محیط کاری منتقل کنید. دیتابیس بازیابی‌شده در مسیر زیر قرار می‌گیرد:

    /workspaces/growfit-restored/backend/data/growfit.sqlite3

قبل از جایگزینی هر دیتابیس موجود، از آن نسخه پشتیبان جداگانه بگیرید و مطمئن شوید سرور متوقف است.

## چه چیزهایی داخل بکاپ هستند؟

- سورس و فایل‌های پروژه، شامل فایل‌های تغییرکرده و untracked که در پوشه پروژه هستند.
- فایل‌های تست، گزارش‌ها، مستندات و تنظیمات غیرمحرمانه.
- Snapshot سازگار دیتابیس اصلی در backend/data/growfit.sqlite3.
- Manifest داخلی شامل شناسه نسخه، زمان، شاخه، Commit، نسخه Schema و Hash دیتابیس.

عمداً از بکاپ حذف می‌شوند: .git, virtualenv, node_modules, cache, __pycache__, فایل‌های log/pid، فایل‌های .env، کلیدها و گواهی‌های خصوصی، پوشه‌های SSH/Cloud credentials و فایل‌های شناخته‌شده credentials. Secretها باید در GitHub Codespaces Secrets مدیریت شوند. اگر فایل داده‌ای مهمی خارج از پوشه مخزن نگهداری می‌شود، باید جداگانه به سیاست بکاپ اضافه شود.

## محدودیت‌ها و ایمنی

- مخزن GrowFit خصوصی است و فقط آرشیوهای رمزنگاری‌شده روی شاخه بکاپ قرار می‌گیرند.
- توکن GitHub داخل بکاپ ذخیره نمی‌شود. ارسال بکاپ از دسترسی Git موجود Codespace به همین مخزن استفاده می‌کند.
- اگر GitHub دسترسی نوشتن محتوا را رد کند، بکاپ ناموفق اعلام می‌شود؛ خطا را از لاگ بررسی کنید.
- بستن پورت 8010 روی Watcher اثر ندارد؛ Watcher مستقل از وب‌سرور اجرا می‌شود.
- خاموشی عادی تلاش نهایی ایجاد می‌کند، اما خاموشی اجباری، حذف فوری Codespace یا قطع شبکه ممکن است قبل از آخرین Push رخ دهد. به همین دلیل بکاپ دوره‌ای و Push پس از تغییرات هم وجود دارد.
- این شاخه در همان مخزن خصوصی است؛ حذف کل مخزن یا از دست‌رفتن دسترسی حساب GitHub می‌تواند آن را هم در معرض خطر قرار دهد. برای بازیابی در برابر حذف کل مخزن، بعداً یک مقصد مستقل مانند مخزن خصوصی دوم یا Object Storage اضافه کنید.
- محدودیت اندازه هر آرشیو رمزنگاری‌شده در این نسخه ۹۰ MiB است. در صورت عبور از آن، سامانه با خطا متوقف می‌شود و بکاپ ناقص را موفق اعلام نمی‌کند.
