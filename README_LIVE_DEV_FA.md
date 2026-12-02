# GrowFit Live Dev — V0.4 (Supervisor)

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
- هیچ حذف خودکار نسخه‌های سالم یا پشتیبان‌ها هنوز اجرا نمی‌شود.

نمایش وضعیت فقط خواندنی از ترمینال: `python dev_status.py --port 8010` یا `python dev_status.py --json`.
SHA ثبت‌شده از پاسخ زنده Health جداست؛ هیچ صفحه مدیریت عمومی ایجاد نشده است.
آزمون محلی: python -m unittest -v test_live_integration test_dev_status
آزمون‌های این شاخه از مخزن و داده آزمایشی استفاده می‌کنند. این سند به‌معنای تأیید اجرای واقعی در Codespaces نیست.
شاخه Gateway موازی دست‌نخورده است؛ این نسخه با آن ادغام نشده و به Staging نیز merge نشده است.
