#!/usr/bin/env python3
"""GrowFit reusable QA runner. Run at repository root; never use production DB.
Dependencies: Python, Node, pytest, Playwright and Chromium. No manual browser.
Exit 0 only when every planned suite passes; 1 for fail or blocked.
"""
import argparse, collections, datetime, json, os, pathlib, shutil, signal, subprocess, sys, tempfile, xml.etree.ElementTree as ET

SCENARIOS = {'backend.tests.test_admin::test_admin_auth_and_overview': ['مدیریت ادمین', 'ورود مدیر و مشاهده داشبورد خالی', 'فقط مدیر مجاز، شمارنده\u200cها صفر و بدون نشست 401'], 'backend.tests.test_admin::test_admin_account_lifecycle_and_audit': ['مدیریت ادمین', 'چرخه ساخت، ویرایش، غیرفعال\u200cسازی، بازیابی و تغییر رمز حساب', 'همه عملیات موفق؛ ورود غیرفعال رد و رویدادها ثبت شوند'], 'backend.tests.test_admin::test_admin_duplicate_email_is_rejected': ['مدیریت ادمین', 'ساخت حساب تکراری از پنل ادمین با حروف بزرگ ایمیل', '409 و عدم ساخت حساب دوم'], 'backend.tests.test_admin::test_permanent_delete_releases_email_and_revokes_sessions': ['مدیریت ادمین', 'حذف دائمی حساب بدون وابستگی و استفاده دوباره از ایمیل', 'حساب و نشست حذف؛ ایمیل آزاد'], 'backend.tests.test_admin::test_permanent_delete_protects_dependent_data': ['مدیریت ادمین', 'حذف دائمی حساب دارای سوابق', 'رد حذف؛ داده وابسته محفوظ'], 'backend.tests.test_athletes::test_profile_revision_and_validation': ['پروفایل و ارتباط ورزشکار', 'ذخیره و ویرایش پروفایل با نسخه قدیمی یا نام خالی', 'نسخه جدید ذخیره؛ 409 تعارض، 422 ورودی نامعتبر، 403 مبدأ/مالک نامعتبر'], 'backend.tests.test_athletes::test_assessment_validation_and_isolation': ['پروفایل و ارتباط ورزشکار', 'ثبت ارزیابی و تلاش ورزشکار دیگر برای مشاهده یا حذف آن', 'ارزیابی معتبر ثبت؛ وزن منفی/تاریخ آینده/ارزیابی خالی رد؛ فقط مالک حذف کند'], 'backend.tests.test_athletes::test_coach_consent_scopes_and_reinvite': ['پروفایل و ارتباط ورزشکار', 'لغو و ایجاد دوباره رابطه مربی و ورزشکار', 'مجوز هر حوزه مستقل و پس از دعوت دوباره خالی باشد'], 'backend.tests.test_athletes::test_athletes_page': ['پروفایل و ارتباط ورزشکار', 'بازکردن صفحه ورزشکار بدون نشست و پس از ورود', 'هدایت به ورود؛ سپس صفحه و JS قابل دریافت'], 'backend.tests.test_athletes::test_v3_migration_preserves_data': ['پروفایل و ارتباط ورزشکار', 'ارتقای دیتابیس نسخه 3', 'حساب و فضای کاری قبلی حفظ شوند'], 'backend.tests.test_athletes::test_coach_assessment_requires_explicit_read_and_write_grants': ['پروفایل و ارتباط ورزشکار', 'نوشتن ارزیابی توسط مربی', 'فقط با مجوز صریح خواندن و نوشتن؛ لغو مجوز مانع شود'], 'backend.tests.test_athletes::test_coach_can_cancel_pending_invitation': ['پروفایل و ارتباط ورزشکار', 'لغو دعوت معلق توسط مربی', 'دعوت لغو و پذیرش دیرهنگام رد شود'], 'backend.tests.test_athletes::test_schema7_backfills_assessment_authors': ['پروفایل و ارتباط ورزشکار', 'ارتقا به schema 7', 'نویسنده ارزیابی قبلی به\u200cدرستی تکمیل شود'], 'backend.tests.test_auth::test_register_hash': ['احراز هویت و نشست', 'ثبت\u200cنام معمولی و ذخیره رمز', '201 و عدم ذخیره متن خام رمز'], 'backend.tests.test_auth::test_register_saves_iranian_profile_and_normalizes_persian_phone': ['احراز هویت و نشست', 'ثبت\u200cنام با شماره موبایل فارسی', 'نرمال\u200cسازی شماره به ارقام لاتین و حفظ مشخصات فارسی'], 'backend.tests.test_auth::test_register_rejects_invalid_iranian_mobile': ['احراز هویت و نشست', 'ثبت\u200cنام با موبایل نامعتبر', '422'], 'backend.tests.test_auth::test_register_requires_profile_fields': ['احراز هویت و نشست', 'ثبت\u200cنام بدون مشخصات اجباری', '422'], 'backend.tests.test_auth::test_profile_update_for_legacy_account': ['احراز هویت و نشست', 'ورود حساب قدیمی فاقد مشخصات کامل', 'صفحه تکمیل پروفایل و ذخیره مشخصات درست'], 'backend.tests.test_auth::test_duplicate': ['احراز هویت و نشست', 'ثبت\u200cنام ایمیل یکسان با تفاوت حروف', '409'], 'backend.tests.test_auth::test_short_password': ['احراز هویت و نشست', 'رمز عبور بسیار کوتاه', '422'], 'backend.tests.test_auth::test_admin_role': ['احراز هویت و نشست', 'انتخاب نقش admin در ثبت\u200cنام عمومی', '422'], 'backend.tests.test_auth::test_wrong_password': ['احراز هویت و نشست', 'ورود با رمز اشتباه', '401'], 'backend.tests.test_auth::test_missing_auth': ['احراز هویت و نشست', 'درخواست هویت بدون نشست', '401'], 'backend.tests.test_auth::test_me_logout': ['احراز هویت و نشست', 'مشاهده هویت سپس خروج', 'نقش صحیح و ابطال توکن پس از خروج'], 'backend.tests.test_auth::test_student_denied': ['احراز هویت و نشست', 'ورزشکار به API مخصوص مربی درخواست می\u200cدهد', '403'], 'backend.tests.test_auth::test_coach_allowed': ['احراز هویت و نشست', 'مربی به API مخصوص مربی درخواست می\u200cدهد', '200'], 'backend.tests.test_auth::test_expiry': ['احراز هویت و نشست', 'استفاده از نشست منقضی', '401'], 'backend.tests.test_auth::test_disabled': ['احراز هویت و نشست', 'ورود/استفاده از حساب غیرفعال', 'رد دسترسی'], 'backend.tests.test_auth::test_change_revokes': ['احراز هویت و نشست', 'تغییر رمز با نشست\u200cهای فعال', 'نشست قبلی باطل شود'], 'backend.tests.test_auth::test_reset_single_use': ['احراز هویت و نشست', 'استفاده دوباره از توکن بازیابی رمز', 'توکن یک\u200cبارمصرف باشد'], 'backend.tests.test_auth::test_rate_limit': ['احراز هویت و نشست', 'تلاش\u200cهای مکرر ورود اشتباه', 'محدودیت تلاش فعال شود'], 'backend.tests.test_auth::test_no_cache': ['احراز هویت و نشست', 'کش\u200cکردن پاسخ هویت خصوصی', 'Cache-Control: no-store'], 'backend.tests.test_auth::test_browser_sessions_are_isolated_by_role_in_one_browser': ['احراز هویت و نشست', 'ورود دو نقش در یک مرورگر و خروج مستقل', 'کوکی و نشست نقش\u200cها مستقل بمانند'], 'backend.tests.test_auth::test_browser_login_accepts_dynamic_codespaces_origin_from_forwarded_headers': ['احراز هویت و نشست', 'ورود پشت پراکسی با دامنه متغیر Codespaces', 'Origin معتبرِ شبیه\u200cسازی\u200cشده پذیرفته شود'], 'backend.tests.test_auth::test_codespaces_uses_https_when_forwarded_proto_is_missing': ['احراز هویت و نشست', 'نبود هدر X-Forwarded-Proto در Codespaces', 'HTTPS مورد انتظار تشخیص داده شود'], 'backend.tests.test_auth::test_browser_login_rejects_foreign_origin_even_when_proxy_headers_are_present': ['احراز هویت و نشست', 'درخواست Origin خارجی با هدر پراکسی', '403'], 'backend.tests.test_auth::test_cookie_mutation_accepts_current_forwarded_codespaces_origin': ['احراز هویت و نشست', 'ویرایش پروفایل با کوکی پشت پراکسی Codespaces', 'درخواست معتبر پذیرفته شود'], 'backend.tests.test_auth::test_browser_login_routes_by_saved_role_even_if_ui_preselection_is_stale': ['احراز هویت و نشست', 'انتخاب نقش اشتباه در UI هنگام ورود', 'نقش واقعی حساب و کوکی متناظر برگردد'], 'backend.tests.test_auth::test_codespaces_exact_env_origin_with_internal_proxy': ['احراز هویت و نشست', 'دامنه دقیق Codespaces از محیط و Host داخلی', 'ثبت\u200cنام/ورود معتبر هر دو نقش؛ Secure cookie و رد دامنه دیگر'], 'backend.tests.test_auth::test_v3_codespaces_rewritten_browser_origin': ['احراز هویت و نشست', 'بازنویسی Origin به localhost توسط پراکسی', 'فقط شرایط مجاز پذیرفته؛ پورت و Fetch-Site نامعتبر رد شوند'], 'backend.tests.test_final::test_headers': ['امنیت و قراردادهای مشترک', 'سربرگ\u200cهای امنیتی صفحه و API', 'CSP و منع iframe، no-referrer و no-store طبق تست'], 'backend.tests.test_final::test_encrypted_restore': ['امنیت و قراردادهای مشترک', 'بازیابی بکاپ رمزنگاری\u200cشده با کلید غلط و صحیح', 'کلید غلط رد؛ حساب محفوظ؛ نشست و توکن بازیابی حذف؛ عدم overwrite فایل'], 'backend.tests.test_final::test_link_consent': ['امنیت و قراردادهای مشترک', 'رضایت برای ایجاد رابطه مربی و ورزشکار', 'دعوت فقط مربی؛ پذیرش فقط ورزشکار؛ لغو رابطه مانع پذیرش قدیمی'], 'backend.tests.test_final::test_auto_sync_owner_guard': ['امنیت و قراردادهای مشترک', 'ارسال همگام\u200cسازی با شناسه حساب تب قدیمی', '403؛ دسترسی به حساب جدید رد'], 'backend.tests.test_final::test_email_reset_flow': ['امنیت و قراردادهای مشترک', 'فراموشی رمز برای ایمیل موجود و ناموجود', 'پاسخ عمومی مشابه؛ فقط حساب موجود ایمیل شبیه\u200cسازی\u200cشده؛ توکن یک\u200cبارمصرف'], 'backend.tests.test_final::test_private_messaging_requires_student_consent_and_active_link': ['امنیت و قراردادهای مشترک', 'پیام خصوصی، لغو رضایت، ارسال و دریافت مجدد', 'رابطه و رضایت لازم؛ پیام نامعتبر رد؛ سابقه پس از رضایت دوباره محفوظ'], 'backend.tests.test_final::test_v7_upgrade_preserves_existing_grants': ['امنیت و قراردادهای مشترک', 'ارتقا از schema 7 به 8', 'مجوزهای قبلی و امکان پیام جدید حفظ شوند'], 'backend.tests.test_final::test_both_authenticated_panels_link_to_server_messaging': ['امنیت و قراردادهای مشترک', 'مسیر پیام\u200cرسانی از هر دو پنل', 'لینک سروری در HTML هر دو نقش وجود داشته باشد'], 'backend.tests.test_foundation::test_migrate_twice': ['دیتابیس و زیرساخت', 'اجرای migration دو بار', 'schema 12 بدون خطا'], 'backend.tests.test_foundation::test_health_and_ready': ['دیتابیس و زیرساخت', 'Health و Readiness سرور', 'وضعیت ok و schema 12'], 'backend.tests.test_foundation::test_no_private_endpoint': ['دیتابیس و زیرساخت', 'درخواست endpointهای خصوصی منتشرنشده', '404'], 'backend.tests.test_foundation::test_unique_email': ['دیتابیس و زیرساخت', 'ایمیل تکراری در سطح دیتابیس', 'محدودیت UNIQUE مانع شود'], 'backend.tests.test_foundation::test_invalid_role': ['دیتابیس و زیرساخت', 'نقش admin در جدول حساب\u200cهای عمومی', 'محدودیت DB مانع شود'], 'backend.tests.test_foundation::test_link_roles': ['دیتابیس و زیرساخت', 'معکوس کردن نقش\u200cها در رابطه', 'قید DB مانع شود'], 'backend.tests.test_foundation::test_document_fk': ['دیتابیس و زیرساخت', 'ثبت سند خصوصی با مالک ناموجود', 'Foreign key مانع شود'], 'backend.tests.test_foundation::test_document_json[invalid]': ['دیتابیس و زیرساخت', 'ثبت سند با JSON خراب', 'قید DB مانع شود'], 'backend.tests.test_foundation::test_document_json[[]]': ['دیتابیس و زیرساخت', 'ثبت سند به\u200cشکل آرایه JSON', 'قید DB مانع شود'], 'backend.tests.test_foundation::test_document_json[null]': ['دیتابیس و زیرساخت', 'ثبت سند با مقدار null JSON', 'قید DB مانع شود'], 'backend.tests.test_foundation::test_persistence': ['دیتابیس و زیرساخت', 'اجرای مجدد migration روی دیتابیس حاوی سند', 'داده و revision سند محفوظ'], 'backend.tests.test_foundation::test_newer_schema_refused': ['دیتابیس و زیرساخت', 'دیتابیس با schema جدیدتر از برنامه', 'migration متوقف شود'], 'backend.tests.test_foundation::test_readiness_failure': ['دیتابیس و زیرساخت', 'دیتابیس ناقص هنگام readiness', '503 و وضعیت unavailable'], 'backend.tests.test_foundation::test_upgrade_schema5_to6_preserves_accounts_and_snapshots': ['دیتابیس و زیرساخت', 'ارتقا از schema 5 به 6', 'حساب و snapshot قدیمی محفوظ'], 'backend.tests.test_g01_5_scenarios::test_pending_invitation_cannot_receive_plan': ['سناریوهای جدید G01.5', 'مربی قبل از پذیرفته\u200cشدن دعوت برنامه می\u200cفرستد', '404، گیرنده و inbox خالی'], 'backend.tests.test_g01_5_scenarios::test_retry_after_lost_response_should_not_duplicate_delivery': ['سناریوهای جدید G01.5', 'تکرار همان ارسال پس از گم\u200cشدن پاسخ شبکه', 'معیار پیشنهادی: فقط یک تحویل منطقی، بدون نسخه تکراری'], 'backend.tests.test_g01_5_scenarios::test_revoked_link_rejects_send_and_seen': ['سناریوهای جدید G01.5', 'ارسال و تأیید دریافت پس از لغو رابطه', 'ارسال و seen هر دو 404؛ inbox خالی'], 'backend.tests.test_g01_5_scenarios::test_history_retention_after_25_updates': ['سناریوهای جدید G01.5', '25 بار به\u200cروزرسانی فضای کاری', 'آخرین 20 نسخه تاریخی در دسترس؛ قدیمی\u200cتر مطابق سیاست حذف شود'], 'backend.tests.test_integration::test_protected_pages': ['یکپارچگی صفحات و مهاجرت داده', 'بازکردن مستقیم صفحات خصوصی بدون ورود', 'redirect به login و عدم دسترسی به dist خام'], 'backend.tests.test_integration::test_cookie_role': ['یکپارچگی صفحات و مهاجرت داده', 'کوکی مربی و بازکردن صفحه ورزشکار', 'کوکی HttpOnly/SameSite Strict؛ هدایت نقش نامعتبر'], 'backend.tests.test_integration::test_student_role': ['یکپارچگی صفحات و مهاجرت داده', 'ورزشکار صفحه مربی را باز می\u200cکند', 'redirect به ورود مربی؛ صفحه خود مجاز'], 'backend.tests.test_integration::test_gender_and_role_bootstrap_selects_dashboard_assets': ['یکپارچگی صفحات و مهاجرت داده', 'داشبورد متناسب با نقش و جنسیت', 'تصاویر محلی مطابق نقش و جنسیت؛ دو کوکی مستقل'], 'backend.tests.test_integration::test_cross_origin': ['یکپارچگی صفحات و مهاجرت داده', 'ارسال درخواست تغییر داده از مبدأ دیگر یا بدون Origin', '403'], 'backend.tests.test_integration::test_logout': ['یکپارچگی صفحات و مهاجرت داده', 'خروج حساب از مسیر مرورگر', 'هویت پس از خروج 401'], 'backend.tests.test_integration::test_snapshot_idempotent': ['یکپارچگی صفحات و مهاجرت داده', 'ارسال دوباره فایل مهاجرت یکسان', 'snapshot تکراری ساخته نشود؛ PIN حذف'], 'backend.tests.test_integration::test_snapshot_isolation': ['یکپارچگی صفحات و مهاجرت داده', 'حساب دیگر snapshot خصوصی را بخواند', 'لیست خالی و 404'], 'backend.tests.test_integration::test_invalid_snapshot': ['یکپارچگی صفحات و مهاجرت داده', 'فایل مهاجرت با ساختار یا نقش اشتباه', '422'], 'backend.tests.test_integration::test_size': ['یکپارچگی صفحات و مهاجرت داده', 'فایل مهاجرت بیش از 2 MiB', '413'], 'backend.tests.test_integration::test_no_private_cache_worker': ['یکپارچگی صفحات و مهاجرت داده', 'کش service worker برای داده خصوصی', 'بدون fetch handler و API بدون نشست 401'], 'backend.tests.test_integration::test_legacy_snapshot_preview_apply_merges_without_overwrite': ['یکپارچگی صفحات و مهاجرت داده', 'ادغام داده قدیمی با داده فعلی و تضاد نام', 'نام فعلی و نسخه قبلی حفظ؛ رکورد جدید اضافه؛ import تکراری بی\u200cاثر'], 'backend.tests.test_integration::test_legacy_import_revision_conflict_requires_new_preview': ['یکپارچگی صفحات و مهاجرت داده', 'تغییر اطلاعات بین پیش\u200cنمایش و تأیید مهاجرت', '409 و حفظ نسخه جدید'], 'backend.tests.test_integration::test_student_legacy_import_rejects_coach_client_records': ['یکپارچگی صفحات و مهاجرت داده', 'ورزشکار فایل مهاجرت حاوی مشتریان مربی می\u200cفرستد', 'رد فایل نامتناسب با نقش'], 'backend.tests.test_integration::test_training_plan_ui_assets_are_served_for_both_roles': ['یکپارچگی صفحات و مهاجرت داده', 'دسترسی هر دو پنل به فایل\u200cهای ارسال برنامه', 'assets مربوطه قابل دریافت و اتصال موجود'], 'backend.tests.test_phase042::test_extended_profile_defaults_and_revision': ['ارزیابی و داده\u200cهای ساخت\u200cیافته', 'پروفایل قدیمی و تغییر سطح تمرین یا تعداد روز', 'مقادیر پیش\u200cفرض، revision و رد 9 روز در هفته'], 'backend.tests.test_phase042::test_structured_assessment_bmi_summary_and_pagination': ['ارزیابی و داده\u200cهای ساخت\u200cیافته', 'ثبت دو ارزیابی و گزارش BMI و تغییر وزن', 'BMI و تغییر وزن مطابق داده نمونه؛ صفحه\u200cبندی و محدودیت ورودی'], 'backend.tests.test_phase042::test_summary_requires_assessment_grant': ['ارزیابی و داده\u200cهای ساخت\u200cیافته', 'خلاصه ارزیابی توسط مربی بدون مجوز', '404 تا دریافت مجوز صریح'], 'backend.tests.test_privacy::test_register_requires_explicit_consent': ['حریم خصوصی', 'ثبت\u200cنام بدون پذیرش حریم خصوصی', '400'], 'backend.tests.test_privacy::test_existing_account_is_gated_until_acceptance': ['حریم خصوصی', 'حساب قدیمی بدون رضایت', 'API با 428 و انتقال به حریم خصوصی تا پذیرش'], 'backend.tests.test_privacy::test_export_and_delete_request': ['حریم خصوصی', 'درخواست دریافت و حذف اطلاعات شخصی', 'export حساب خود و درخواست حذف pending (نه حذف فوری)'], 'backend.tests.test_privacy::test_local_font_and_sports_assets_are_served': ['حریم خصوصی', 'دریافت فونت فارسی و تصاویر ورزشی محلی', 'HTTP 200 و MIME درست؛ بدون وابستگی فونت Google در سیاست'], 'backend.tests.test_privacy::test_withdraw_consent_blocks_data_apis': ['حریم خصوصی', 'پس\u200cگرفتن رضایت کاربر', 'API داده با 428؛ export همچنان مجاز'], 'backend.tests.test_run_local::test_port_fallback_when_preferred_port_is_busy': ['راه\u200cاندازی', 'پورت پیش\u200cفرض اشغال باشد', 'انتخاب پورت جایگزین طبق تست run_local'], 'backend.tests.test_training_plans::test_coach_can_send_plan_to_accepted_student_and_student_can_view_it': ['ارسال و دریافت برنامه', 'ارسال برنامه معتبر مربی به ورزشکار مرتبط', '201؛ inbox دقیق؛ seen موفق؛ مربی به inbox دسترسی ندارد'], 'backend.tests.test_training_plans::test_plan_delivery_requires_active_link_and_correct_roles': ['ارسال و دریافت برنامه', 'ارسال برنامه بدون رابطه فعال و نقش غیرمجاز', '404 یا 403؛ طرح خالی 422'], 'backend.tests.test_training_plans::test_revoked_coach_student_link_hides_shared_plan': ['ارسال و دریافت برنامه', 'لغو رابطه پس از ارسال برنامه', 'برنامه در inbox پنهان شود'], 'backend.tests.test_training_plans::test_invalid_plan_is_not_sent_and_inbox_is_owner_scoped': ['ارسال و دریافت برنامه', 'ارسال ساختار نامعتبر و مشاهده inbox توسط حساب دیگر', '422 برای ساختار خراب؛ مالک درست فقط؛ seen غیرمالک 404 و header نامتناسب 403'], 'backend.tests.test_workspace::test_revision': ['پایداری فضای کاری', 'ذخیره تکراری و تعارض نسخه', 'revision ثابت برای داده یکسان، 409 برای قدیمی، تاریخچه و حذف PIN'], 'backend.tests.test_workspace::test_isolation': ['پایداری فضای کاری', 'دو حساب مربی متفاوت در یک مرورگر', 'داده و تاریخچه هر حساب جدا'], 'backend.tests.test_workspace::test_auth_and_validation': ['پایداری فضای کاری', 'فضای کاری بدون نشست یا با نقش/JSON غلط', '401/403/422؛ فضای کاری معتبر ذخیره شود'], 'backend.tests.test_workspace::test_backup': ['پایداری فضای کاری', 'کپی بکاپ و بازیابی روی فایل جدید', 'حساب محفوظ؛ overwrite ممنوع'], 'backend.tests.test_workspace::test_stale_tab_cannot_read_or_overwrite_other_account_workspace': ['پایداری فضای کاری', 'تب قدیمی پس از تغییر حساب هم\u200cنقش', 'خواندن/نوشتن تاریخچه و workspace با مالک قبلی 403'], 'backend.tests.test_workspace::test_workspace_and_delivery_survive_app_restart': ['پایداری فضای کاری', 'راه\u200cاندازی دوباره app با همان دیتابیس', 'تحویل برنامه، نشست و فضای کاری طبق assertionهای تست حفظ شوند']}

EXTRA_TEST = '"""G01.5 extra integration scenarios; temporary DB via client fixture."""\nfrom test_integration import client, account, ORIGIN\n\nPLAN={\'id\':\'p\',\'title\':\'QA\',\'days\':[\'Day 1\'],\'weeks\':[[{\'ex\':[{\'id\':\'e\',\'name\':\'Squat\',\'sets\':3}]}]]}\n\ndef linked(c, accept=True):\n    coach=account(c,\'coach\',\'g015-coach@example.com\').json()[\'id\']\n    student=account(c,\'student\',\'g015-student@example.com\').json()[\'id\']\n    h={**ORIGIN,\'X-GrowFit-Role\':\'coach\',\'X-GrowFit-Owner\':coach}\n    s={**ORIGIN,\'X-GrowFit-Role\':\'student\',\'X-GrowFit-Owner\':student}\n    assert c.post(\'/api/v1/links/invite\',headers=h,json={\'email\':\'g015-student@example.com\'}).status_code==202\n    if accept:\n        assert c.post(f\'/api/v1/links/{coach}/{student}/decision\',headers=s,json={\'accept\':True}).status_code==200\n    return coach,student,h,s,{\'student_id\':student,\'title\':\'QA\',\'plan\':PLAN}\n\ndef test_pending_invitation_cannot_receive_plan(client):\n    _,_,h,s,body=linked(client,False)\n    assert client.get(\'/api/v1/training-plans/recipients\',headers=h).json()==[]\n    assert client.post(\'/api/v1/training-plans/send\',headers=h,json=body).status_code==404\n    assert client.get(\'/api/v1/training-plans/received\',headers=s).json()==[]\n\ndef test_retry_after_lost_response_should_not_duplicate_delivery(client):\n    # An explicit operation ID identifies a single action across retries.\n    _,_,h,s,body=linked(client)\n    body={**body,\'operation_id\':\'95dcbb15-c2ce-4504-9b06-fdb2eb5f82fb\'}\n    first=client.post(\'/api/v1/training-plans/send\',headers=h,json=body)\n    retry=client.post(\'/api/v1/training-plans/send\',headers=h,json=body)\n    assert first.status_code==201 and retry.status_code==200\n    assert first.json()[\'id\']==retry.json()[\'id\']\n    inbox=client.get(\'/api/v1/training-plans/received\',headers=s).json()\n    assert len(inbox)==1\n\n\ndef test_operation_id_cannot_be_reused_for_changed_plan(client):\n    _,_,h,s,body=linked(client)\n    body={**body,\'operation_id\':\'95dcbb15-c2ce-4504-9b06-fdb2eb5f82fb\'}\n    assert client.post(\'/api/v1/training-plans/send\',headers=h,json=body).status_code==201\n    assert client.post(\'/api/v1/training-plans/send\',headers=h,json={**body,\'title\':\'Different\'}).status_code==409\n    assert len(client.get(\'/api/v1/training-plans/received\',headers=s).json())==1\n\n\ndef test_new_operation_id_allows_intentional_resend(client):\n    _,_,h,s,body=linked(client)\n    first=client.post(\'/api/v1/training-plans/send\',headers=h,json={**body,\'operation_id\':\'95dcbb15-c2ce-4504-9b06-fdb2eb5f82fb\'})\n    second=client.post(\'/api/v1/training-plans/send\',headers=h,json={**body,\'operation_id\':\'85dcbb15-c2ce-4504-9b06-fdb2eb5f82fb\'})\n    assert first.status_code==second.status_code==201\n    assert first.json()[\'id\']!=second.json()[\'id\']\n    assert len(client.get(\'/api/v1/training-plans/received\',headers=s).json())==2\n\n\ndef test_revoked_link_rejects_send_and_seen(client):\n    coach,student,h,s,body=linked(client)\n    sent=client.post(\'/api/v1/training-plans/send\',headers=h,json=body)\n    assert sent.status_code==201\n    assert client.post(f\'/api/v1/links/{coach}/{student}/revoke\',headers=h).status_code==200\n    assert client.post(\'/api/v1/training-plans/send\',headers=h,json=body).status_code==404\n    assert client.post(f\'/api/v1/training-plans/{sent.json()["id"]}/seen\',headers=s).status_code==404\n    assert client.get(\'/api/v1/training-plans/received\',headers=s).json()==[]\n\ndef test_history_retention_after_25_updates(client):\n    owner=account(client,\'coach\',\'g015-history@example.com\').json()[\'id\']\n    h={**ORIGIN,\'X-GrowFit-Role\':\'coach\',\'X-GrowFit-Owner\':owner}\n    for n in range(25):\n        r=client.put(\'/api/v1/workspace\',headers=h,json={\'revision\':n,\'data\':{\'role\':\'coach\',\'student\':{\'name\':str(n)},\'clients\':[]}})\n        assert r.status_code==200 and r.json()[\'revision\']==n+1\n    history=client.get(\'/api/v1/workspace/history\',headers=h).json()\n    assert [r[\'revision\'] for r in history]==list(range(24,4,-1))\n    assert client.get(\'/api/v1/workspace/history/4\',headers=h).status_code==404\n    assert client.get(\'/api/v1/workspace/history/5\',headers=h).json()[\'data\'][\'student\'][\'name\']==\'4\'\n'


SCENARIOS.update({
 'backend.tests.test_g01_5_scenarios::test_retry_after_lost_response_should_not_duplicate_delivery': ['ارسال برنامه','تلاش مجدد با شناسه عملیات یکسان پس از گم‌شدن پاسخ','201 سپس 200؛ همان شناسه تحویل و فقط یک برنامه'],
 'backend.tests.test_g01_5_scenarios::test_operation_id_cannot_be_reused_for_changed_plan': ['ارسال برنامه','تغییر محتوا با شناسه عملیات قبلی','409 و حفظ تحویل اول'],
 'backend.tests.test_g01_5_scenarios::test_new_operation_id_allows_intentional_resend': ['ارسال برنامه','ارسال عمدی دوباره با شناسه عملیات جدید','دو تحویل مستقل و پاسخ 201 برای هر دو'],
})

BROWSER_PROBE = r"""
import sys, shutil
import playwright
from playwright.sync_api import sync_playwright
print('Python:',sys.version.split()[0], flush=True)
with sync_playwright() as p:
    print('Playwright Chromium:', p.chromium.executable_path, flush=True)
    print('System Chromium:', shutil.which('chromium') or shutil.which('chromium-browser') or shutil.which('google-chrome'), flush=True)
    browser=p.chromium.launch(headless=True)
    try:
        page=browser.new_page()
        page.set_content('<title>GrowFit QA</title>')
        assert page.title()=='GrowFit QA'
        print('Browser startup and local page: PASS',flush=True)
    finally: browser.close()
"""


def safe_text(value):
    return str(value or '').replace('|', '\\|').replace('\r', '').replace('\n', ' ').strip()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=pathlib.Path, default=pathlib.Path.cwd())
    parser.add_argument('--no-browser', action='store_true', help='Skip browser tests; report remains incomplete')
    args = parser.parse_args()
    root = args.root.resolve()
    if not (root/'source/build.py').is_file() or not (root/'backend/app.py').is_file():
        parser.error('Run in the GrowFit repository root (or pass --root).')
    stamp = datetime.datetime.now().strftime('%Y%m%d-%H%M%S-%f')
    logs = root/'qa-reports'/('runner-'+stamp)
    logs.mkdir(parents=True)
    md_path = root/'GrowFit-QA-Result.md'
    json_path = root/'GrowFit-QA-Result.json'
    suites, backend, browser = [], [], []
    env = {k:v for k,v in os.environ.items() if not k.startswith(('GROWFIT_', 'PYTEST_', 'PYTHONPATH')) and k not in ('CODESPACES','CODESPACE_NAME','GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN','HTTP_PROXY','HTTPS_PROXY','ALL_PROXY','http_proxy','https_proxy','all_proxy')}
    env.update(PYTHONUTF8='1', PYTHONIOENCODING='utf-8', NO_PROXY='localhost,127.0.0.1', no_proxy='localhost,127.0.0.1')
    try:
        commit=subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,stderr=subprocess.DEVNULL,text=True).strip()
        dirty=bool(subprocess.check_output(['git','status','--porcelain','--untracked-files=no'],cwd=root,text=True).strip())
    except (OSError,subprocess.CalledProcessError):
        commit='unknown';dirty=None
    with tempfile.TemporaryDirectory(prefix='growfit-qa-runner-') as tmp:
        work=pathlib.Path(tmp)/'source-copy';work.mkdir()
        env.update(GROWFIT_DB_PATH=str(pathlib.Path(tmp)/'qa.sqlite3'), GROWFIT_QA_REPORTS=str(logs/'browser'), GROWFIT_PORT='8010')
        def ignore(directory,names):
            d=pathlib.Path(directory)
            return [n for n in names if n in {'.git','__pycache__','.pytest_cache','node_modules','.venv','venv'} or n.startswith('.env') or n.endswith(('.sqlite','.sqlite3','.sqlite-wal','.sqlite-shm','.sqlite3-wal','.sqlite3-shm','.db','.db-wal','.db-shm','.pem','.key')) or (d==root/'backend' and n=='data') or (d==root/'source' and n=='dist') or (d/n).is_symlink()]
        def add(name,status,detail='',log=''):
            suites.append(dict(name=name,status=status,detail=detail,log=log))
            print(f'[{status}] {name}',flush=True)
        def run(name,cmd,timeout=300,is_browser=False):
            log=logs/(name.replace('/','-')+'.log')
            status='FAIL';detail=''
            try:
                with log.open('w',encoding='utf-8') as fp:
                    kw={'start_new_session':True} if os.name=='posix' else {}
                    proc=subprocess.Popen(cmd,cwd=work,env=env,stdout=fp,stderr=subprocess.STDOUT,**kw)
                    try: rc=proc.wait(timeout=timeout)
                    except subprocess.TimeoutExpired:
                        if os.name=='posix':
                            try: os.killpg(proc.pid,signal.SIGKILL)
                            except ProcessLookupError: pass
                        else: proc.kill()
                        proc.wait();rc=None
                if rc==0: status='PASS'
                elif rc is None: status='BLOCKED';detail='Timeout'
                else:
                    detail=f'Exit {rc}'
                    content=log.read_text(encoding='utf-8',errors='replace')
                    if is_browser and any(x in content for x in ('ERR_BLOCKED_BY_ADMINISTRATOR','Executable doesn\'t exist','Missing X server','Host system is missing dependencies','No module named \'playwright\'','Failed to launch','error while loading shared libraries')):
                        status='BLOCKED';detail+='; browser environment unavailable (inspect log)'
            except OSError as exc: status='BLOCKED';detail=str(exc)
            add(name,status,detail,str(log.relative_to(root)))
            return status
        try:
            # Copy only source/test directories; do not copy production DB, .env or symlinks.
            for directory in ('backend','source','tests','tools'):
                source=root/directory
                if source.is_symlink(): raise RuntimeError('Refusing symlinked source directory: '+directory)
                shutil.copytree(source,work/directory,ignore=ignore)
            for name in ('run_local.py','VERSION.txt'):
                source=root/name
                if source.is_file() and not source.is_symlink(): shutil.copy2(source,work/name)
            extra=work/'backend/tests/test_g01_5_scenarios.py'
            if not extra.exists(): extra.write_text(EXTRA_TEST,encoding='utf-8')
            py=sys.executable
            build=run('build',[py,'source/build.py'])
            if build=='PASS':
                xml=logs/'pytest.xml'
                run('backend',[py,'-m','pytest','-q','backend/tests',f'--junitxml={xml}'],timeout=900)
                if xml.is_file():
                    for c in ET.parse(xml).findall('.//testcase'):
                        key=c.get('classname','')+'::'+c.get('name','')
                        status='PASS';detail=''
                        for tag in ('failure','error','skipped'):
                            x=c.find(tag)
                            if x is not None:
                                status={'failure':'FAIL','error':'FAIL','skipped':'BLOCKED'}[tag];detail=x.get('message','')[:500];break
                        group,title,expected=SCENARIOS.get(key,('تست جدید',c.get('name',''),'مطابق assertion تست'))
                        backend.append(dict(id=key,group=group,scenario=title,expected=expected,status=status,detail=detail))
                else: add('backend-report','BLOCKED','JUnit report was not generated')
                missing=set(SCENARIOS)-{c['id'] for c in backend}
                for key in sorted(missing):
                    group,title,expected=SCENARIOS[key];backend.append(dict(id=key,group=group,scenario=title,expected=expected,status='BLOCKED',detail='Test result missing'))
                if missing: add('baseline-coverage','BLOCKED',f'{len(missing)} of {len(SCENARIOS)} reference test results missing')
                for f in ['tests/domain-smoke.js','tests/integrated-qa-72.js','tests/online-plan-runtime.js','tests/exercise-energy-engine.js','tests/timer-bridge-runtime.js']+sorted(str(p.relative_to(work)) for p in (work/'tools').glob('test_*.js')):
                    run(pathlib.Path(f).name,['node',f])
                run('static-check',[py,'tests/check.py'])
                run('compile',[py,'-m','compileall','-q','backend','tools','tests','run_local.py','source/build.py'])
                if args.no_browser: add('browser','BLOCKED','Skipped by --no-browser')
                else:
                    run('browser-preflight',[py,'-c',BROWSER_PROBE],timeout=90,is_browser=True)
                    run('online-plan-browser',[py,'tests/online-plan-browser.py'],timeout=240,is_browser=True)
                    run('admin-browser-smoke',[py,'tests/admin-browser-smoke.py'],timeout=240,is_browser=True)
                    run('qa-engine',[py,'tests/qa_engine/run.py'],timeout=1200,is_browser=True)
                    report=logs/'browser/latest.json'
                    if report.is_file():
                        b=json.loads(report.read_text(encoding='utf-8'));browser=b.get('scenarios',[])
                        summary=b.get('summary',{})
                        if summary.get('blocked',0) or summary.get('failed',0) or len(browser)<66:
                            add('browser-coverage','FAIL' if summary.get('failed',0) else 'BLOCKED',str(summary))
                    else: add('browser-report','BLOCKED','No QA engine JSON report; inspect log')
            else: add('remaining-suites','BLOCKED','Build failed; tests not run on stale assets')
        except (Exception,KeyboardInterrupt) as exc:
            add('runner','BLOCKED',str(exc))
    counts=collections.Counter(c['status'] for c in backend)
    bc=collections.Counter(c.get('status','UNKNOWN') for c in browser)
    complete=bool(suites) and all(x['status']=='PASS' for x in suites) and len(backend)>=len(SCENARIOS) and all(x['status']=='PASS' for x in backend) and len(browser)>=66 and all(x.get('status')=='PASS' for x in browser)
    for suite in suites:
        if suite['status']!='PASS' and suite.get('log'):
            p=root/suite['log']
            if p.is_file():
                suite['diagnostic_tail']='\n'.join(p.read_text(encoding='utf-8',errors='replace').splitlines()[-35:])[-6500:]
    report=dict(commit=commit,tracked_changes=dirty,timestamp=stamp,status='PASS' if complete else 'INCOMPLETE',backend_summary=dict(counts),browser_summary=dict(bc),suites=suites,backend=backend,browser=browser,logs=str(logs.relative_to(root)))
    json_path.write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
    lines=['# GrowFit QA — نتیجه اجرای خودکار','',f'- Commit: `{commit}`; tracked changes: {dirty}',f'- Overall: **{report["status"]}**',f'- Backend: {dict(counts)}',f'- Browser QA Engine: {dict(bc)}',f'- Logs: `{logs.relative_to(root)}`','- تست روی کپی سورس و دیتابیس موقت؛ پراکسی عمومی Codespaces و انتقال داده محلی بین دامنه‌ها در این اجرا پوشش داده نمی‌شوند.','', '## مجموعه تست‌ها','','| Suite | Status | Detail | Log |','|---|---|---|---|']
    for s in suites: lines.append('| '+' | '.join(safe_text(s[k]) for k in ('name','status','detail','log'))+' |')
    lines+=['','## سناریوهای Backend','','| # | حوزه | سناریو | انتظار | نتیجه | توضیح | شناسه |','|---:|---|---|---|---|---|---|']
    for i,c in enumerate(backend,1): lines.append('| '+str(i)+' | '+' | '.join(safe_text(c[k]) for k in ('group','scenario','expected','status','detail','id'))+' |')
    lines+=['','## سناریوهای مرورگر','','| سناریو | نتیجه | توضیح |','|---|---|---|']
    for c in browser: lines.append('| '+' | '.join(safe_text(c.get(k,'')) for k in ('name','status','detail'))+' |')
    lines+=['','## جزئیات خطاهای اجرایی (بدون نیاز به ارسال جداگانه لاگ)']
    for suite in suites:
        if suite.get('diagnostic_tail'):
            lines+=['','### '+suite['name']+' — '+suite['status'],'']
            lines.extend('    '+line for line in suite['diagnostic_tail'].splitlines())
    md_path.write_text('\n'.join(lines)+'\n',encoding='utf-8')
    print(f'Backend: {dict(counts)} | Browser: {dict(bc)} | Overall: {report["status"]}')
    print('Report:',md_path.name,'| JSON:',json_path.name,flush=True)
    return 0 if complete else 1

if __name__=='__main__':
    sys.exit(main())
