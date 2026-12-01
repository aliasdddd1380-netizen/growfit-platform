# GrowFit — Integrated Phase 7.1 + Schematic + Per-Set Timer

این بسته یک پروژه واحد شامل سایت GrowFit، موتور محاسبه انرژی تمرین، شماتیک بدن، انتخابگر حرکت مربی، نقشه حرارتی و تایمر هر ست است.

## شروع سریع
در Windows، Python 3.12/3.13 را نصب کن و `START-GROWFIT.bat` را اجرا کن.

## گزارش‌ها
- `GROWFIT-INTEGRATION-REPORT-FA.md` — معماری ادغام و محدودیت‌ها
- `qa-reports/QA-78-SCENARIOS-FA.md` — گزارش ۷۸ سناریوی یکپارچه
- `qa-reports/latest.html` — گزارش ۶۶ سناریوی QA مرورگر/API
- `qa-reports/latest.json` — داده خام QA مرورگر/API

## آزمون مجدد
```powershell
python source/build.py
node tests/integrated-qa-72.js
node tests/timer-bridge-runtime.js
python tests/check.py
python -m pytest backend/tests -q
```

برای QA مرورگر:
```powershell
python tests/qa_engine/run.py
```
در این محیط ۱۹ سناریوی مرورگر به علت محدودیت دسترسی Chromium به localhost مسدود شدند؛ روی Windows/Chrome یا Edge واقعی تکرار شوند.

## وضعیت
Internal Integrated Preview / Release Candidate. پیش از انتشار عمومی، تست واقعی Chrome/Edge و بازبینی روابط آناتومیک و مجوز Artwork لازم است.


## اصلاحیه Build ویندوز
در این بسته خواندن کاتالوگ شماتیک ورزشکار با UTF-8 صریح انجام می‌شود تا خطای `UnicodeDecodeError` در ویندوز با کدگذاری پیش‌فرض cp1252 رخ ندهد. اسکریپت ادغام نیز در صورت وجود قبلی محل اتصال شماتیک، از درج تکراری جلوگیری می‌کند. گزارش: `qa-reports/BUILD-FIX-UTF8-WINDOWS-FA.md`.
