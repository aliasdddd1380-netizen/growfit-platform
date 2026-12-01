/* Collect only the account profile fields required for role- and gender-aware GrowFit UI. */
(() => {
  const account = window.GF_SERVER;
  if (!account) return;
  const complete = () => !!(
    account.first_name && account.first_name.trim().length >= 2 &&
    account.last_name && account.last_name.trim().length >= 2 &&
    account.phone && /^09\d{9}$/.test(String(account.phone)) &&
    (account.gender === 'male' || account.gender === 'female')
  );
  if (complete()) return;

  const show = () => {
    if (document.getElementById('gf-profile-gate')) return;
    const layer = document.createElement('div');
    layer.id = 'gf-profile-gate';
    layer.dir = 'rtl';
    layer.innerHTML = `
      <style>
        #gf-profile-gate{position:fixed;inset:0;z-index:100000;background:rgba(4,10,7,.82);backdrop-filter:blur(12px);display:grid;place-items:center;padding:18px;font-family:"GrowFit Persian",Tahoma,sans-serif}
        #gf-profile-gate .gf-box{width:min(100%,480px);max-height:min(92dvh,760px);overflow:auto;background:#142019;color:#f1f7f0;border:1px solid #405747;border-radius:24px;padding:24px;box-shadow:0 28px 90px #0009}
        #gf-profile-gate h2{font-size:23px;margin:0 0 8px}#gf-profile-gate p{color:#b8c9bc;line-height:1.9;font-size:13px;margin:0 0 18px}
        #gf-profile-gate .gf-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}#gf-profile-gate label{display:block;font-size:12px;color:#c5d3c8;margin-bottom:6px}
        #gf-profile-gate input,#gf-profile-gate select{width:100%;min-height:48px;padding:11px 12px;border:1px solid #405747;border-radius:12px;background:#0c1510;color:#f4f7f3;font:inherit;outline:none}
        #gf-profile-gate input:focus,#gf-profile-gate select:focus{border-color:#a9e56b;box-shadow:0 0 0 3px #a9e56b22}
        #gf-profile-gate .gf-full{grid-column:1/-1}#gf-profile-gate button{width:100%;min-height:50px;border:0;border-radius:13px;background:#a9e56b;color:#102016;font:inherit;font-weight:800;margin-top:16px;cursor:pointer}
        #gf-profile-gate .gf-error{display:none;margin-top:12px;padding:10px;border-radius:10px;background:#40221e;color:#ffd7cc;font-size:12px;line-height:1.8}#gf-profile-gate .gf-error.on{display:block}
        @media(max-width:420px){#gf-profile-gate .gf-box{padding:18px}#gf-profile-gate .gf-grid{grid-template-columns:1fr}#gf-profile-gate .gf-full{grid-column:auto}}
      </style>
      <section class="gf-box" role="dialog" aria-modal="true" aria-labelledby="gf-profile-title">
        <h2 id="gf-profile-title">تکمیل اطلاعات حساب</h2>
        <p>برای نمایش تصاویر متناسب با پروفایل و تکمیل حساب، لطفاً نام، شماره تماس و جنسیت خود را ثبت کنید. این اطلاعات فقط برای حساب و تجربه کاربری GrowFit استفاده می‌شود.</p>
        <form id="gf-profile-form" class="gf-grid">
          <div><label for="gf-first">نام</label><input id="gf-first" name="first_name" autocomplete="given-name" maxlength="60" required></div>
          <div><label for="gf-last">نام خانوادگی</label><input id="gf-last" name="last_name" autocomplete="family-name" maxlength="60" required></div>
          <div class="gf-full"><label for="gf-phone">شماره موبایل</label><input id="gf-phone" name="phone" type="tel" inputmode="tel" dir="ltr" placeholder="09121234567" autocomplete="tel" maxlength="16" required></div>
          <div class="gf-full"><label for="gf-gender">جنسیت</label><select id="gf-gender" name="gender" required><option value="">انتخاب کنید</option><option value="female">خانم</option><option value="male">آقا</option></select></div>
          <div class="gf-full"><button id="gf-profile-submit" type="submit">ذخیره و ادامه</button><div id="gf-profile-error" class="gf-error" role="alert"></div></div>
        </form>
      </section>`;
    document.body.appendChild(layer);
    const $ = id => layer.querySelector('#' + id);
    $('gf-first').value = account.first_name || '';
    $('gf-last').value = account.last_name || '';
    $('gf-phone').value = account.phone || '';
    $('gf-gender').value = account.gender === 'male' || account.gender === 'female' ? account.gender : '';
    $('gf-first').focus();
    $('gf-profile-form').addEventListener('submit', async event => {
      event.preventDefault();
      const button = $('gf-profile-submit'), error = $('gf-profile-error');
      button.disabled = true; button.textContent = 'در حال ذخیره…'; error.classList.remove('on');
      const payload = {
        first_name: $('gf-first').value.trim(),
        last_name: $('gf-last').value.trim(),
        phone: $('gf-phone').value.trim(),
        gender: $('gf-gender').value
      };
      try {
        const response = await fetch('/api/v1/auth/profile', {
          method: 'PATCH', headers: {'Content-Type':'application/json'}, body: JSON.stringify(payload)
        });
        if (!response.ok) {
          const data = await response.json().catch(() => ({}));
          throw new Error(data.detail || 'ذخیره اطلاعات انجام نشد. موارد را بررسی کنید.');
        }
        const data = await response.json();
        Object.assign(account, data);
        document.documentElement.dataset.gfGender = data.gender;
        layer.remove();
        window.dispatchEvent(new CustomEvent('growfit:profile-updated', {detail:data}));
      } catch (err) {
        error.textContent = err.message || 'ارتباط با سرور برقرار نشد.';
        error.classList.add('on');
      } finally {
        button.disabled = false; button.textContent = 'ذخیره و ادامه';
      }
    });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', show, {once:true});
  else show();
})();
