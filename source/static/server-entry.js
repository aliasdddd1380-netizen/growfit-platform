/* Server-backed account registration and login. The local-only legacy login remains in login.template.html. */
if (window.GF_SERVER_LOGIN) {
  const $ = id => document.getElementById(id);
  const roles = [...document.querySelectorAll('.role')];
  let role = new URLSearchParams(location.search).get('role') === 'student' ? 'student' : 'coach';
  let register = false, busy = false;

  const profileFields = document.createElement('div');
  profileFields.id = 'gfRegisterProfile';
  profileFields.className = 'gf-register-grid';
  profileFields.hidden = true;
  profileFields.innerHTML = `
    <div class="field"><label for="gfFirstName">نام</label><input id="gfFirstName" name="first_name" autocomplete="given-name" maxlength="60" required></div>
    <div class="field"><label for="gfLastName">نام خانوادگی</label><input id="gfLastName" name="last_name" autocomplete="family-name" maxlength="60" required></div>
    <div class="field"><label for="gfPhone">شماره موبایل</label><input id="gfPhone" name="phone" type="tel" inputmode="tel" dir="ltr" placeholder="09121234567" autocomplete="tel" maxlength="16" required></div>
    <div class="field"><label for="gfGender">جنسیت</label><select id="gfGender" name="gender" required><option value="">انتخاب کنید</option><option value="female">خانم</option><option value="male">آقا</option></select></div>`;

  const emailField = document.createElement('div');
  emailField.className = 'field';
  emailField.innerHTML = '<label for="email">ایمیل</label><input id="email" name="email" type="email" required maxlength="254" autocomplete="username">';
  $('loginForm').prepend(emailField);
  $('loginForm').insertBefore(profileFields, emailField);

  $('password').removeAttribute('inputmode');
  $('password').maxLength = 128;
  $('password').required = true;
  $('confirmPin').removeAttribute('inputmode');
  $('confirmPin').maxLength = 128;
  $('confirmPin').minLength = 12;
  $('confirmPin').autocomplete = 'new-password';
  $('confirmField').querySelector('label').textContent = 'تکرار رمز عبور';
  $('remember').closest('label').hidden = true;
  $('forgotLink').textContent = 'بازیابی رمز';
  $('forgotLink').href = '#';

  const privacyField = document.createElement('label');
  privacyField.id = 'privacyConsentField';
  privacyField.hidden = true;
  privacyField.style.cssText = 'display:flex;gap:9px;align-items:flex-start;margin:14px 0;color:#b7c5b8;font-size:12px;line-height:1.9';
  privacyField.innerHTML = '<input id="privacyConsent" type="checkbox" style="width:auto;margin-top:5px"><span>با <a href="/privacy.html" target="_blank" rel="noopener" style="color:#D4FC79;text-decoration:underline">سیاست حریم خصوصی</a> موافقم و اجازه می‌دهم اطلاعات حساب و داده‌های ورزشی‌ام طبق توضیحات آن پردازش شود.</span>';
  $('loginForm').insertBefore(privacyField, $('submitBtn'));

  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'role';
  toggle.style.cssText = 'width:100%;margin-top:12px';
  $('loginForm').append(toggle);

  function show(message) {
    $('msg').textContent = message;
    $('msg').className = 'msg show';
  }
  async function apiMessage(response, fallback) {
    const data = await response.json().catch(() => ({}));
    if (typeof data.detail === 'string') {
      if (data.detail === 'Account unavailable') return 'ثبت‌نام انجام نشد؛ ممکن است ایمیل قبلاً ثبت شده باشد. اگر حساب داری وارد شو یا از ادمین بخواه وضعیت حساب را بررسی کند.';
      if (data.detail === 'Origin rejected') return 'درخواست از آدرس فعلی Codespaces تأیید نشد؛ صفحه را از آدرس فعلی پورت باز کن و دوباره تلاش کن.';
      if (data.detail === 'Role session mismatch') return 'نشست ورود با نقش حساب هماهنگ نیست؛ دوباره وارد شو.';
      return data.detail;
    }
    if (Array.isArray(data.detail) && data.detail[0]?.msg) return 'لطفاً اطلاعات فرم را کامل و درست وارد کنید.';
    return fallback;
  }
  function draw() {
    roles.forEach(button => {
      button.classList.toggle('active', button.dataset.role === role);
      button.setAttribute('aria-pressed', String(button.dataset.role === role));
    });
    $('pinLabel').textContent = register ? 'رمز عبور (حداقل ۱۲ کاراکتر)' : 'رمز عبور حساب';
    $('password').autocomplete = register ? 'new-password' : 'current-password';
    $('password').minLength = register ? 12 : 1;
    $('confirmField').hidden = !register;
    $('confirmPin').required = register;
    $('gfRegisterProfile').hidden = !register;
    ['gfFirstName','gfLastName','gfPhone','gfGender'].forEach(id => { $(id).required = register; });
    $('privacyConsentField').hidden = !register;
    toggle.textContent = register ? 'حساب دارم؛ ورود' : 'حساب ندارم؛ ثبت‌نام';
    $('submitBtn').textContent = register ? 'ساخت حساب و ورود' : 'ورود مستقیم به پنل';
    $('msg').className = 'msg';
  }

  roles.forEach(button => button.addEventListener('click', () => {
    if (!busy) { role = button.dataset.role; draw(); }
  }));
  toggle.addEventListener('click', () => { if (!busy) { register = !register; draw(); } });
  draw();

  document.querySelector('.hint').textContent = 'با حساب شخصی وارد شو؛ برای ثبت‌نام، اطلاعات هویتی و تماس و جنسیت لازم است.';
  document.querySelector('.foot').textContent = 'GrowFit · ورود و ثبت‌نام';

  $('forgotLink').onclick = async event => {
    event.preventDefault();
    if (confirm('درخواست ارسال توکن بازیابی به ایمیل؟ برای وارد کردن توکن موجود، لغو را بزنید.')) {
      const email = $('email').value || prompt('ایمیل حساب');
      if (!email) return;
      try {
        const response = await fetch('/api/v1/auth/request-reset', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email})});
        show(response.ok ? 'اگر حساب موجود باشد، توکن به ایمیل ارسال می‌شود.' : response.status === 503 ? 'ارسال ایمیل تنظیم نشده است؛ از مدیر توکن دریافت کنید.' : 'درخواست ناموفق؛ دوباره تلاش کنید.');
      } catch { show('ارتباط با سرور قطع است.'); }
      return;
    }
    const token = prompt('توکن یک‌بارمصرف بازیابی'); if (!token) return;
    const password = prompt('رمز جدید (حداقل ۱۲ کاراکتر)'); if (!password) return;
    fetch('/api/v1/auth/reset-password', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,new_password:password})})
      .then(response => show(response.ok ? 'رمز تغییر کرد؛ وارد شوید.' : 'بازیابی ناموفق بود.'))
      .catch(() => show('ارتباط با سرور قطع است.'));
  };

  $('loginForm').onsubmit = async event => {
    event.preventDefault();
    if (busy) return;
    busy = true; $('submitBtn').disabled = true;
    let accountCreated = false;
    try {
      const body = {email:$('email').value.trim(), password:$('password').value, role};
      if (register) {
        if (body.password.length < 12) throw new Error('رمز عبور باید حداقل ۱۲ کاراکتر باشد.');
        if (body.password !== $('confirmPin').value) throw new Error('تکرار رمز عبور با رمز اصلی یکسان نیست.');
        if (!$('privacyConsent').checked) throw new Error('برای ساخت حساب، ابتدا سیاست حریم خصوصی را بخوان و تأیید کن.');
        Object.assign(body, {
          first_name:$('gfFirstName').value.trim(),
          last_name:$('gfLastName').value.trim(),
          phone:$('gfPhone').value.trim(),
          gender:$('gfGender').value,
          privacy_consent:true
        });
        const created = await fetch('/api/v1/auth/register', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
        if (!created.ok) throw new Error(await apiMessage(created, 'ثبت‌نام ناموفق؛ اطلاعات را بررسی کنید.'));
        accountCreated = true;
        register = false; draw();
      }
      const response = await fetch('/api/v1/auth/browser-login', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:body.email,password:body.password,role})});
      if (!response.ok) throw new Error(await apiMessage(response, 'ورود ناموفق؛ ایمیل، رمز یا محدودیت تلاش را بررسی کنید.'));
      const user = await response.json();
      location.replace('/' + user.role + '.html');
    } catch (error) {
      show((accountCreated ? 'حساب ساخته شد؛ دوباره ثبت‌نام نکن. برای ورود تلاش کن. ' : '') + (error.message || 'ارتباط با سرور قطع است.'));
    } finally {
      busy = false; $('submitBtn').disabled = false; $('password').value = ''; $('confirmPin').value = '';
    }
  };

  if ('serviceWorker' in navigator) navigator.serviceWorker.getRegistrations().then(registrations => Promise.all(registrations.filter(r => r.scope === location.origin + '/').map(r => r.unregister()))).catch(() => {});
  if ('caches' in window) caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('growfit-')).map(key => caches.delete(key)))).catch(() => {});
}
