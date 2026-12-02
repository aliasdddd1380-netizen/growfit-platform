# GrowFit Live Dev Server (نسخه ۱.۰ — حداقلی)

موتور مستقل که پورت ثابت `8010` را نگه می‌دارد، شاخه Staging را زیر نظر دارد، نسخه جدید را در worktree جدا Build و تست می‌کند و در صورت موفقیت فعال می‌کند. کاربر فقط مرورگر را رفرش می‌کند. فقط کتابخانه استاندارد پایتون لازم است.

## اجرا
```bash
python run_dev.py --port 8010
python run_dev.py --status          # وضعیت (JSON)
python run_dev.py --retry-failed    # پاک‌کردن فهرست SHAهای شکست‌خورده
python run_dev.py --no-auto-pull    # یک بار انتشار، بدون ناظر Git
```

## تنظیمات (متغیرهای محیطی)
| متغیر | پیش‌فرض |
|---|---|
| `GF_DEV_PORT` | `8010` |
| `GF_DEV_BRANCH` | `qa/integrated-phase7.1-staging` |
| `GF_DEV_POLL_SECONDS` | `20` |
| `GF_DEV_AUTO_PULL` | `1` |
| `GF_DEV_STATE_DIR` | `~/.growfit-dev` |
| `GROWFIT_DB_PATH` | `backend/data/growfit.sqlite3` (مخزن اصلی، خارج از worktreeها) |
| `GF_DEV_KEEP_RELEASES` | `3` |
| `GF_DEV_ALLOW_REQ_CHANGE` | `0` (تغییر requirements نیاز به تأیید دستی دارد) |
| `GF_DEV_BUILD_CMD` / `GF_DEV_TEST_CMD` / `GF_DEV_WORKER_CMD` | `source/build.py` / `compileall backend` / `uvicorn app:app` |
| `GF_DEV_REPO` | پوشه‌ی مخزن (پیش‌فرض: کنار `run_dev.py`) |

## رفتار
- gateway روی `8010` همیشه روشن است؛ اگر پورت اشغال باشد با خطای واضح متوقف می‌شود و هرگز به پورت دیگر نمی‌رود.
- worker روی loopback و پورت داخلی تصادفی اجرا می‌شود؛ کانکشن‌های باز تا `drain` روی worker قدیمی می‌مانند.
- Build/تست فقط روی worktree کاندیدا؛ شکست = نسخه سالم قبلی می‌ماند، SHA شکست‌خورده دوباره Build نمی‌شود.
- قبل از فعال‌سازی، پشتیبان SQLite با API رسمی (`sqlite3.backup`) و integrity_check گرفته می‌شود. rollback خودکار دیتابیس وجود ندارد.
- خطای Git/شبکه: retry با backoff محدود؛ نسخه فعال ادامه می‌دهد. تغییرات محلی کاربر هرگز reset نمی‌شود.
- یک نمونه‌ی موتور در هر state dir (قفل فایل) → باز شدن مجدد Codespaces پروسه‌ی تکراری نمی‌سازد.

## آزمون
```bash
python -m unittest tests.test_dev_server -v
```
آزمون‌ها روی مخزن Git موقت و backend ساختگی اجرا می‌شوند، نه دیتابیس واقعی.

## محدودیت‌ها
- هنوز روی مخزن واقعی GrowFit (Codespaces) اجرا و تأیید نشده است.
- تعویض worker لحظه‌ای کوتاه است ولی بدون وقفه بودن تضمین نمی‌شود.
- Codespaces میزبانی ۲۴ ساعته نیست.
- آزمون پیش‌فرض فقط compile است؛ برای pytest/QA کامل `GF_DEV_TEST_CMD` را تنظیم کنید.
