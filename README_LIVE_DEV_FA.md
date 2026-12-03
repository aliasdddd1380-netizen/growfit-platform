# GrowFit Live Dev — V1.0 release candidate (Supervisor)

مسیر واحد آزمایشی: `python run_live.py --host 0.0.0.0 --port 8010`.
این فرمان هم Watcher و هم Controller را اجرا می‌کند؛ اجرای جداگانه dev_watch.py یا run_dev.py لازم نیست.

- شاخه پایش: qa/integrated-phase7.1-staging؛ فاصله پیش‌فرض ۲۰ ثانیه.
- مسیر DB: GROWFIT_DB_PATH یا backend/data/growfit.sqlite3. فایل DB موجود لازم است؛ موتور در صورت نبودن آن متوقف می‌شود و حساب خالی جایگزین نمی‌کند.
- وضعیت: GF_DEV_STATE_DIR یا ~/.growfit-dev/<hash-of-checkout>. پوشه باید خصوصی باشد (chmod 700).
- postAttachCommand به .devcontainer/start-live.sh متصل شده است. قفل flock جلوی اجرای تکراری را می‌گیرد. launcher.log در مسیر وضعیت ثبت می‌شود.
- اگر سرور قدیمی پورت 8010 را اشغال کرده است، موتور آن را متوقف نمی‌کند؛ ابتدا با هماهنگی مدیر، سرور قدیمی را متوقف کنید. پورت دیگری انتخاب نمی‌شود.
- در Codespaces پورت باید Private باقی بماند.
- Watcher فقط نسخه آماده‌شده را اعلام می‌کند؛ Controller پس از بررسی DB، تست آماده‌بودن روی DB موقت و backup نسخه را فعال می‌کند. تغییر schema و migration خودکار مسدود است.
- در تعویض worker ممکن است وقفه کوتاه وجود داشته باشد. Codespaces میزبانی دائمی نیست.
- فایل‌های status.json و active.json به‌ترتیب وضعیت build و نسخه فعال را نشان می‌دهند.
- پاک‌سازی worktreeهای قدیمی فقط به‌صورت آفلاین و با تأیید صریح انجام می‌شود؛ پشتیبان‌ها حذف نمی‌شوند.
- ابتدا با موتور و Watcher متوقف، `python dev_cleanup.py` را برای پیش‌نمایش اجرا کنید. فقط در صورت تأیید فهرست، `python dev_cleanup.py --apply`؛ سه نسخه اخیر به‌علاوه active/prepared حفظ می‌شوند.

نمایش وضعیت فقط خواندنی از ترمینال: `python dev_status.py --port 8010` یا `python dev_status.py --json`.
SHA ثبت‌شده از پاسخ زنده Health جداست؛ هیچ صفحه مدیریت عمومی ایجاد نشده است.
آزمون محلی: python -m unittest -v test_live_integration test_dev_status test_dev_cleanup
آزمون‌های این شاخه از مخزن و داده آزمایشی استفاده می‌کنند. این سند به‌معنای تأیید اجرای واقعی در Codespaces نیست.
شاخه Gateway موازی دست‌نخورده است؛ این نسخه با آن ادغام نشده و به Staging نیز merge نشده است.

## تأیید Codespaces بدون داده واقعی
در یک Codespace جدید و جدا روی شاخه `feature/live-dev-server-v03-supervisor`، پس از نصب وابستگی‌ها، از ترمینال فقط اجرا کنید:

```bash
bash .devcontainer/qa-preview.sh
```

این فرمان یک DB آزمایشی و state مستقل ایجاد می‌کند و شاخه آزمایشی را روی 8010 اجرا می‌کند. پورت را از تب Ports با وضعیت Private باز کنید. سرور واقعی و DB قبلی نباید متوقف یا جابه‌جا شوند. اگر پورت اشغال است، تست را در Codespace جدا انجام دهید؛ پورت تغییر نمی‌کند. این فرمان برای آزمون است نه cutover عملیاتی.

قبل از Merge به Staging: بررسی QA آخرین SHA، مقایسه Chromium با Staging، و تأیید عملی پورت Private در Codespaces. وضعیت سبز یک workflow به‌تنهایی به معنی موفقیت تک‌تک سناریوها نیست. خطاهای قدیمی باید جداگانه بررسی شوند. پاک‌سازی خودکار در حین سرویس عمداً فعال نیست.
