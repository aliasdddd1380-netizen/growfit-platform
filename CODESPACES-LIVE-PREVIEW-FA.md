# اجرای زنده GrowFit در GitHub Codespaces

محیط توسعه از پیش برای GrowFit آماده شده است.

## شروع

1. این لینک را باز کن:
   https://github.com/codespaces/new?repo=aliasdddd1380-netizen/growfit-platform&ref=qa%2Fintegrated-phase7.1-staging
2. روی **Create codespace** کلیک کن و منتظر آماده‌شدن محیط بمان.
3. تنظیمات `.devcontainer/devcontainer.json` به‌صورت خودکار وابستگی‌ها را نصب و Build را اجرا می‌کند.
4. بعد از اتصال محیط، سرور GrowFit روی پورت 8010 بالا می‌آید.
5. اگر پیش‌نمایش خودکار باز نشد، در VS Code به تب **Ports** برو و برای پورت 8010 گزینه **Open in Browser** را بزن.

## مشاهده تغییرات زنده

- تغییرات HTML/CSS/JS را در Codespaces ذخیره کن؛ اگر Build لازم بود، آن را دوباره اجرا کن.
- در مرورگر Preview صفحه را Refresh کن.
- برای تغییرات Python یا Backend، سرور را Restart کن.
- لاگ سرور: `/tmp/growfit-codespaces.log`.

## نکات

- این آدرس Preview توسعه است، نه سایت Production.
- از داده آزمایشی استفاده کن؛ دیتابیس Production را متصل نکن.
- برای توقف سرور در ترمینال Codespaces از `pkill -f 'run_local.py --port 8010'` استفاده کن.
- Codespaces ممکن است براساس سهمیه حساب هزینه داشته باشد؛ پس از پایان کار محیط را Stop کن.
