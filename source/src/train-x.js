/* ===== training extras: per-day type, cardio, CrossFit WODs, scroll helpers ===== */
var TX_READY=false; /* normDB() also runs early while the script is loading */
Object.assign(KIND,{
 card:{n:'هوازی',f:[['sets','تعداد بخش'],['work','مدت هر بخش (دقیقه)'],['dist','مسافت (km)'],['inten','شدت یا ناحیه ضربان'],['rest','استراحت بین بخش‌ها (دقیقه)']],cols:['مسافت (km)','مدت (دقیقه)'],p0:'km'},
 wod:{n:'WOD (کراس‌فیت)',f:[],cols:['',''],p0:''}
});
const CG=(n,h,d)=>({n,k:'card',g:0,d:Object.assign({sets:1,reps:'',tempo:'',rest:0},d),h});
const WG=(n,h,wd)=>({n,k:'wod',g:0,d:{sets:'',reps:'',tempo:'',rest:''},wd:Object.assign({cap:'',rounds:'',scheme:'',rest:'',sc:''},wd),h});
Object.assign(SYS,{
 cst:CG('ثابت (ناحیه ۲)','هوازی پیوسته با شدت ثابت و قابل صحبت کردن؛ پایه هوازی و ریکاوری بهتر.',{work:30,dist:'',inten:'ناحیه ۲ (حدود ۶۰ تا ۷۰٪ ضربان بیشینه)'}),
 clsd:CG('طولانی و آهسته (LSD)','مدت طولانی با شدت پایین؛ برای ظرفیت هوازی.',{work:60,dist:'',inten:'ناحیه ۱ تا ۲'}),
 ctmp:CG('تمپو (آستانه)','شدت «کمی سخت ولی پایدار» برای بالا بردن آستانه لاکتات.',{work:20,dist:'',inten:'RPE 7 (آستانه)'}),
 cfar:CG('فارتلک','تغییر آزاد شدت در طول مسیر؛ ساختار را در یادداشت بنویس.',{work:30,dist:'',inten:'تغییر شدت آزاد'}),
 cpyr:CG('هرمی (پله‌ای)','بخش‌های تند با مدت افزایشی و کاهشی (مثلاً ۱-۲-۳-۴-۳-۲-۱ دقیقه).',{work:25,dist:'',inten:'RPE 7 تا 8'}),
 crec:CG('ریکاوری فعال','حرکت سبک برای ریکاوری؛ شدت بسیار پایین.',{work:20,dist:'',inten:'RPE 3'}),
 cwu:CG('گرم‌کردن / سردکردن','بخش سبک قبل یا بعد از تمرین اصلی.',{work:10,dist:'',inten:'RPE 3'}),
 cvo2:{n:'اینتروال VO2max (مثلاً ۴×۴)',k:'int',g:0,d:{sets:4,work:240,rest:180,inten:'۹۰ تا ۹۵٪ ضربان بیشینه'},h:'دورهای چهار دقیقه‌ای با شدت بالا و استراحت فعال؛ مدت کار به ثانیه.'},
 csit:{n:'اسپرینت اینتروال (SIT)',k:'int',g:0,d:{sets:6,work:30,rest:150,inten:'تمام‌توان'},h:'اسپرینت‌های ۳۰ ثانیه‌ای با استراحت طولانی؛ مدت به ثانیه.'},
 chill:{n:'تپه‌دویی / پله',k:'int',g:0,d:{sets:8,work:45,rest:90,inten:'RPE 8'},h:'تکرارهای سربالایی یا پله با برگشت آهسته.'},
 wft:WG('For Time (زمان‌دار)','حرکت‌ها را با کمترین زمان تمام کن؛ شاگرد زمان را ثبت می‌کند.',{rounds:'1'}),
 wrft:WG('Rounds For Time (چند دور، زمان‌دار)','چند دور ثابت را با کمترین زمان تمام کن.',{rounds:'5'}),
 wlad:WG('لدر (۲۱-۱۵-۹)','تعداد تکرار با هر دور کم یا زیاد می‌شود؛ الگو را بنویس.',{scheme:'21-15-9'}),
 wchip:WG('چیپر (Chipper)','یک فهرست بلند از حرکت‌ها، یک بار از اول تا آخر.',{}),
 wamrap:WG('AMRAP (حداکثر دور)','در مدت مشخص تا جایی که می‌توانی دور بزن؛ نتیجه = دور کامل + تکرار اضافه.',{cap:'12'}),
 wemom:WG('EMOM / E2MOM','در شروع هر دقیقه (یا هر چند دقیقه) کار را شروع کن؛ باقی‌مانده زمان استراحت است.',{cap:'20',scheme:'هر ۱ دقیقه'}),
 wtab:WG('تاباتا (Tabata)','معمولاً ۸ دور ۲۰ ثانیه کار و ۱۰ ثانیه استراحت.',{rounds:'8',scheme:'۲۰ ثانیه کار / ۱۰ ثانیه استراحت'}),
 wdb:WG('Death By (مرگ تدریجی)','هر دقیقه یک تکرار بیشتر از دقیقه قبل؛ تا وقتی که دیگر نتوانی.',{scheme:'دقیقه n: n تکرار'}),
 wint:WG('اینتروال (کار : استراحت)','ایستگاه‌ها با زمان ثابت کار و استراحت.',{rounds:'3',scheme:'۱ دقیقه کار / ۱ دقیقه استراحت'})
});
Object.assign(SPORTS,{
 cf:{n:'کراس‌فیت و فانکشنال',c:'#ff5a5f',h:'WOD، قدرت و ژیمناستیک؛ فرمت‌های For Time، AMRAP، EMOM، تاباتا، لدر و ...',sys:['wft','wrft','wlad','wchip','wamrap','wemom','wtab','wdb','wint','st','f55','ss','hold','cst','hiit']},
 cardio:{n:'هوازی و کاندیشنینگ',c:'#4cc3ff',h:'دویدن، دوچرخه، روئینگ، شنا و ...؛ سیستم‌های ثابت، تمپو، فارتلک، اینتروال و ...',sys:['cst','clsd','ctmp','cfar','cpyr','crec','cwu','cvo2','hiit','csit','chill','tab','emom']},
 grp:{n:'کلاس گروهی',c:'#D7FA5E',h:'ایستگاهی، سیرکوئیت، تاباتا، EMOM و WOD برای کلاس‌های گروهی.',sys:['cir','bcir','hiit','tab','emom','bw','hold','st','wamrap','wft','wemom','cst']}
});
Object.assign(LIBLET,{cf:'xbcsa',cardio:'a',grp:'sctxa'});
LIB.push(
['تراستر (Thruster)','چهارسر','شانه','x'],['اسنچ (Snatch)','کل بدن','','x'],['پاور اسنچ (Power Snatch)','کل بدن','','x'],['اسکوات اسنچ (Squat Snatch)','کل بدن','','x'],['هنگ پاور اسنچ (Hang Power Snatch)','کل بدن','','x'],
['کلین (Clean)','کل بدن','','x'],['پاور کلین (Power Clean)','کل بدن','','x'],['اسکوات کلین (Squat Clean)','کل بدن','','x'],['هنگ پاور کلین (Hang Power Clean)','کل بدن','','x'],['کلین و جرک (Clean & Jerk)','کل بدن','','x'],
['پوش پرس (Push Press)','شانه','پشت‌بازو','x'],['پوش جرک (Push Jerk)','شانه','پشت‌بازو','x'],['اسپلیت جرک (Split Jerk)','شانه','پشت‌بازو','x'],['اورهد اسکوات (Overhead Squat)','چهارسر','شانه','x'],
['فرانت اسکوات (Front Squat)','چهارسر','سرینی','x'],['بک اسکوات (Back Squat)','چهارسر','سرینی','x'],['ددلیفت سومو و های‌پول (SDHP)','همسترینگ','شانه','x'],['اورهد پرس (Strict Press)','شانه','پشت‌بازو','x'],
['وال‌بال (Wall Ball)','چهارسر','شانه','x'],['کتل‌بل سوینگ (KB Swing)','سرینی','همسترینگ','x'],['گابلت اسکوات (Goblet Squat)','چهارسر','سرینی','x'],['ترکیش گت‌آپ (Turkish Get-up)','کل بدن','','x'],
['دمبل اسنچ (DB Snatch)','کل بدن','','x'],['دمبل کلین و جرک (DB Clean & Jerk)','کل بدن','','x'],['دمبل تراستر (DB Thruster)','چهارسر','شانه','x'],['دویل پرس (Devil Press)','کل بدن','','x'],
['باکس جامپ (Box Jump)','چهارسر','سرینی','x'],['باکس جامپ اور (Box Jump Over)','چهارسر','سرینی','x'],['باکس استپ‌آپ (Box Step-up)','چهارسر','سرینی','x'],['برپی باکس جامپ (Burpee Box Jump)','کل بدن','','x'],
['بارفیکس کیپینگ (Kipping Pull-up)','پشت','جلوبازو','x'],['چست‌تو‌بار (Chest-to-Bar)','پشت','جلوبازو','x'],['تو‌تو‌بار (Toes-to-Bar)','شکم','','x'],['نی‌تو‌البو (Knees-to-Elbow)','شکم','','x'],
['ماسل‌آپ حلقه (Ring Muscle-up)','پشت','سینه','x'],['ماسل‌آپ میله (Bar Muscle-up)','پشت','سینه','x'],['دیپ حلقه (Ring Dip)','سینه','پشت‌بازو','x'],['هندستند پوش‌آپ (HSPU)','شانه','پشت‌بازو','x'],['هندستند واک (Handstand Walk)','شانه','شکم','x'],
['دابل‌آندر (Double-under)','ساق','کل بدن','x'],['روئینگ (کالری)','کل بدن','','x'],['روئینگ (متر)','کل بدن','','x'],['ایربایک (کالری)','کل بدن','','x'],['اسکی‌ارگ (کالری)','کل بدن','','x'],['دویدن (متر)','کل بدن','','x'],
['سیت‌آپ (Sit-up)','شکم','','x'],['سیت‌آپ GHD (GHD Sit-up)','شکم','','x'],['هولو راک (Hollow Rock)','شکم','','x'],['وی‌آپ (V-up)','شکم','','x'],['بک اکستنشن (Back Extension)','کمر','','x'],
['پیستول (Pistol)','چهارسر','سرینی','x'],['لانج واکینگ (Walking Lunge)','چهارسر','سرینی','x'],['طناب بالارفتن (Rope Climb)','پشت','جلوبازو','x'],['هل دادن اسلد (Sled Push)','چهارسر','سرینی','x'],['فارمر کری (Farmer Carry)','ساعد','کل بدن','x'],
['کلین کیسه شن (Sandbag Clean)','کل بدن','','x'],['مدبال کلین (Med-ball Clean)','کل بدن','','x'],['چرخاندن تایر (Tire Flip)','کل بدن','','x'],['اسلج‌همر (Sledgehammer)','کل بدن','','x'],['شاتل ران (Shuttle Run)','کل بدن','','x'],['خزیدن خرسی (Bear Crawl)','کل بدن','','x'],
['کتل‌بل اسنچ (KB Snatch)','کل بدن','','x'],['کتل‌بل کلین و پرس (KB Clean & Press)','شانه','کل بدن','x'],
['دویدن روی تردمیل','کل بدن','','a'],['دویدن بیرون','کل بدن','','a'],['دویدن تپه‌ای','کل بدن','','a'],['پیاده‌روی سریع','کل بدن','','a'],['پیاده‌روی شیب‌دار (تردمیل)','کل بدن','','a'],['دوچرخه ثابت','کل بدن','','a'],['دوچرخه جاده','کل بدن','','a'],['اسپینینگ','کل بدن','','a'],
['الپتیکال','کل بدن','','a'],['روئینگ (ارگ)','کل بدن','','a'],['اسکی‌ارگ (SkiErg)','کل بدن','','a'],['ایربایک (Assault Bike)','کل بدن','','a'],['شنا','کل بدن','','a'],['طناب‌زنی (هوازی)','کل بدن','','a'],['پله‌نورد (Stairmaster)','کل بدن','','a'],['کوهنوردی','کل بدن','','a'],['باتل‌روپ (Battle Rope)','کل بدن','','a'],['شاتل ران (هوازی)','کل بدن','','a']
);
/* ---------- benchmark WODs ---------- */
const WODS=[
 {g:'Girls',n:'Fran',f:'wlad',scheme:'21-15-9',mv:[['تراستر (Thruster)','','43/30 kg'],['بارفیکس کیپینگ (Kipping Pull-up)','','']]},
 {g:'Girls',n:'Cindy',f:'wamrap',cap:'20',mv:[['بارفیکس','5',''],['شنا','10',''],['اسکوات هوایی','15','']]},
 {g:'Girls',n:'Annie',f:'wlad',scheme:'50-40-30-20-10',mv:[['دابل‌آندر (Double-under)','',''],['سیت‌آپ (Sit-up)','','']]},
 {g:'Girls',n:'Helen',f:'wrft',rounds:'3',mv:[['دویدن (متر)','400 m',''],['کتل‌بل سوینگ (KB Swing)','21','24/16 kg'],['بارفیکس','12','']]},
 {g:'Girls',n:'Diane',f:'wlad',scheme:'21-15-9',mv:[['ددلیفت','','102/70 kg'],['هندستند پوش‌آپ (HSPU)','','']]},
 {g:'Girls',n:'Grace',f:'wft',rounds:'1',mv:[['کلین و جرک (Clean & Jerk)','30','61/43 kg']]},
 {g:'Girls',n:'Isabel',f:'wft',rounds:'1',mv:[['اسنچ (Snatch)','30','61/43 kg']]},
 {g:'Girls',n:'Karen',f:'wft',rounds:'1',mv:[['وال‌بال (Wall Ball)','150','9/6 kg']]},
 {g:'Girls',n:'Jackie',f:'wchip',mv:[['روئینگ (متر)','1000 m',''],['تراستر (Thruster)','50','20/15 kg'],['بارفیکس','30','']]},
 {g:'Girls',n:'Elizabeth',f:'wlad',scheme:'21-15-9',mv:[['اسکوات کلین (Squat Clean)','','61/43 kg'],['دیپ حلقه (Ring Dip)','','']]},
 {g:'Girls',n:'Nancy',f:'wrft',rounds:'5',mv:[['دویدن (متر)','400 m',''],['اورهد اسکوات (Overhead Squat)','15','43/30 kg']]},
 {g:'Girls',n:'Mary',f:'wamrap',cap:'20',mv:[['هندستند پوش‌آپ (HSPU)','5',''],['پیستول (Pistol)','10',''],['بارفیکس','15','']]},
 {g:'Girls',n:'Barbara',f:'wrft',rounds:'5',rest:'180',mv:[['بارفیکس','20',''],['شنا','30',''],['سیت‌آپ (Sit-up)','40',''],['اسکوات هوایی','50','']],note:'بین هر دور ۳ دقیقه استراحت.'},
 {g:'Girls',n:'Chelsea',f:'wemom',cap:'30',scheme:'هر ۱ دقیقه',mv:[['بارفیکس','5',''],['شنا','10',''],['اسکوات هوایی','15','']]},
 {g:'Girls',n:'Angie',f:'wchip',mv:[['بارفیکس','100',''],['شنا','100',''],['سیت‌آپ (Sit-up)','100',''],['اسکوات هوایی','100','']]},
 {g:'Girls',n:'Eva',f:'wrft',rounds:'5',mv:[['دویدن (متر)','800 m',''],['کتل‌بل سوینگ (KB Swing)','30','32/24 kg'],['بارفیکس','30','']]},
 {g:'Girls',n:'Kelly',f:'wrft',rounds:'5',mv:[['دویدن (متر)','400 m',''],['باکس جامپ (Box Jump)','30','60/50 cm'],['وال‌بال (Wall Ball)','30','9/6 kg']]},
 {g:'Girls',n:'Amanda',f:'wlad',scheme:'9-7-5',mv:[['ماسل‌آپ حلقه (Ring Muscle-up)','',''],['اسکوات اسنچ (Squat Snatch)','','61/43 kg']]},
 {g:'Girls',n:'Linda (3 Bars of Death)',f:'wlad',scheme:'10-9-8-7-6-5-4-3-2-1',mv:[['ددلیفت','','۱٫۵ برابر وزن بدن'],['پرس سینه هالتر','','۱ برابر وزن بدن'],['کلین (Clean)','','۰٫۷۵ برابر وزن بدن']]},
 {g:'Girls',n:'Nicole',f:'wamrap',cap:'20',mv:[['دویدن (متر)','400 m',''],['بارفیکس','حداکثر تکرار','']],note:'بعد از هر ۴۰۰ متر، حداکثر بارفیکس پشت سر هم؛ تعداد را ثبت کن.'},
 {g:'Girls',n:'Lynne',f:'wrft',rounds:'5',mv:[['پرس سینه هالتر','حداکثر تکرار','وزن بدن'],['بارفیکس','حداکثر تکرار','']],note:'نتیجه: مجموع تکرارها در ۵ دور؛ فقط استراحت کوتاه.'},
 {g:'Hero / سنگین',n:'Murph',f:'wchip',mv:[['دویدن (متر)','1.6 km',''],['بارفیکس','100',''],['شنا','200',''],['اسکوات هوایی','300',''],['دویدن (متر)','1.6 km','']],note:'اگر جلیقه داری: 9/6 kg. بارفیکس، شنا و اسکوات را می‌توانی بین دورها تقسیم کنی.'},
 {g:'Hero / سنگین',n:'DT',f:'wrft',rounds:'5',mv:[['ددلیفت','12','70/47.5 kg'],['هنگ پاور کلین (Hang Power Clean)','9','70/47.5 kg'],['پوش جرک (Push Jerk)','6','70/47.5 kg']]},
 {g:'Hero / سنگین',n:'Michael',f:'wrft',rounds:'3',mv:[['دویدن (متر)','800 m',''],['بک اکستنشن (Back Extension)','50',''],['سیت‌آپ (Sit-up)','50','']]},
 {g:'Hero / سنگین',n:'JT',f:'wlad',scheme:'21-15-9',mv:[['هندستند پوش‌آپ (HSPU)','',''],['دیپ حلقه (Ring Dip)','',''],['شنا','','']]},
 {g:'Hero / سنگین',n:'Nate',f:'wamrap',cap:'20',mv:[['ماسل‌آپ میله (Bar Muscle-up)','2',''],['هندستند پوش‌آپ (HSPU)','4',''],['کتل‌بل سوینگ (KB Swing)','8','32/24 kg']]},
 {g:'Hero / سنگین',n:'Badger',f:'wrft',rounds:'3',mv:[['اسکوات کلین (Squat Clean)','30','43/30 kg'],['بارفیکس','30',''],['دویدن (متر)','800 m','']]},
 {g:'Hero / سنگین',n:'Randy',f:'wft',rounds:'1',mv:[['پاور اسنچ (Power Snatch)','75','34/25 kg']]},
 {g:'Hero / سنگین',n:'Holleyman',f:'wrft',rounds:'30',mv:[['وال‌بال (Wall Ball)','5','9/6 kg'],['هندستند پوش‌آپ (HSPU)','3',''],['پاور کلین (Power Clean)','1','102/70 kg']]},
 {g:'کلاسیک',n:'Fight Gone Bad',f:'wint',rounds:'3',scheme:'۵ ایستگاه × ۱ دقیقه، یک دقیقه استراحت بین دورها',mv:[['وال‌بال (Wall Ball)','','9/6 kg'],['ددلیفت سومو و های‌پول (SDHP)','','34/25 kg'],['باکس جامپ (Box Jump)','','50/40 cm'],['پوش پرس (Push Press)','','34/25 kg'],['روئینگ (کالری)','','']],note:'نتیجه = مجموع تکرارها (روئینگ بر اساس کالری) در ۳ دور.'},
 {g:'کلاسیک',n:'Tabata Squat',f:'wtab',rounds:'8',scheme:'۲۰ ثانیه کار / ۱۰ ثانیه استراحت',mv:[['اسکوات هوایی','حداکثر تکرار','']],note:'نتیجه = کمترین تکرار در یک دور.'},
 {g:'کلاسیک',n:'Death by Burpees',f:'wdb',scheme:'دقیقه n: n برپی',mv:[['برپی','n','']],note:'نتیجه = آخرین دقیقه‌ای که کامل شد.'},
 {g:'نمونهٔ آماده (غیررسمی)',n:'AMRAP 12 سه‌تایی',f:'wamrap',cap:'12',mv:[['وال‌بال (Wall Ball)','15','9/6 kg'],['باکس جامپ (Box Jump)','10','60/50 cm'],['تو‌تو‌بار (Toes-to-Bar)','5','']]},
 {g:'نمونهٔ آماده (غیررسمی)',n:'EMOM 20 کمپلکس',f:'wemom',cap:'20',scheme:'هر ۱ دقیقه',mv:[['پاور کلین (Power Clean)','1',''],['فرانت اسکوات (Front Squat)','1',''],['پوش جرک (Push Jerk)','1','']],note:'وزنه را با ۶۰ تا ۷۰٪ بیشینه انتخاب کن؛ کمپلکس را بدون زمین گذاشتن هالتر انجام بده.'},
 {g:'نمونهٔ آماده (غیررسمی)',n:'چیپر ۵۰-۴۰-۳۰-۲۰-۱۰',f:'wchip',mv:[['وال‌بال (Wall Ball)','50','9/6 kg'],['باکس جامپ (Box Jump)','40','60/50 cm'],['بارفیکس','30',''],['برپی','20',''],['تراستر (Thruster)','10','43/30 kg']],note:'سقف زمان پیشنهادی ۲۰ دقیقه.'},
 {g:'نمونهٔ آماده (غیررسمی)',n:'روئینگ و برپی',f:'wrft',rounds:'5',mv:[['روئینگ (متر)','500 m',''],['برپی','15','']]}
];
const CPRE=[
 {n:'۳۰ دقیقه ثابت ناحیه ۲',sys:'cst',name:'دویدن روی تردمیل',d:{work:30}},
 {n:'۶۰ دقیقه LSD',sys:'clsd',name:'دوچرخه جاده',d:{work:60}},
 {n:'تمپو ۲۰ دقیقه',sys:'ctmp',name:'دویدن بیرون',d:{work:20},note:'۱۰ دقیقه گرم‌کردن، ۲۰ دقیقه تمپو، ۵ دقیقه سردکردن.'},
 {n:'فارتلک ۳۰ دقیقه',sys:'cfar',name:'دویدن بیرون',d:{work:30},note:'مثلاً ۱ دقیقه تند، ۲ دقیقه آهسته، ۸ تا ۱۰ بار.'},
 {n:'اینتروال VO2max ۴×۴',sys:'cvo2',name:'دویدن روی تردمیل',d:{}},
 {n:'HIIT ۳۰/۳۰ × ۱۰',sys:'hiit',name:'ایربایک (Assault Bike)',d:{sets:10,work:30,rest:30,inten:'RPE 8'}},
 {n:'اسپرینت SIT ۶×۳۰ ثانیه',sys:'csit',name:'اسپینینگ',d:{}},
 {n:'تپه‌دویی ۸×۴۵ ثانیه',sys:'chill',name:'دویدن تپه‌ای',d:{}},
 {n:'هرمی ۱-۲-۳-۴-۳-۲-۱',sys:'cpyr',name:'روئینگ (ارگ)',d:{work:25},note:'دقیقه‌های تند: ۱-۲-۳-۴-۳-۲-۱ با استراحت فعال هم‌مدت.'},
 {n:'ریکاوری فعال ۲۰ دقیقه',sys:'crec',name:'پیاده‌روی سریع',d:{work:20}}
];
/* ---------- which sport is a given day? ---------- */
const SPICON={body:'🏋️ ',fit:'🤸 ',trx:'🎗 ',foot:'⚽ ',fsal:'⚽ ',cf:'🔥 ',cardio:'🏃 ',grp:'👥 '};
function daySportKey(p,d,fb){const k=p&&p.dt&&p.dt[d];return (k&&SPORTS[k])?k:((fb&&SPORTS[fb])?fb:'body')}
const dayKey=()=>{const c=C();return c?daySportKey(c.plan,UI.d,c.sport):'body'};
function dayIcon(p,i,fb){const k=p&&p.dt&&p.dt[i];return k&&SPORTS[k]?(SPICON[k]||'')+'':''}
function curSportKey(){
 if(DB.role==='coach'){const c=C();if(!c)return 'body';return (UI.cvc||UI.ctab==='plan')?daySportKey(c.plan,UI.d,c.sport):(c.sport&&SPORTS[c.sport]?c.sport:'body')}
 const s=S(),pr=s&&s.profile;return (UI.sTab==='train'&&s.plan)?daySportKey(s.plan,UI.d,pr&&pr.sport):((pr&&pr.sport&&SPORTS[pr.sport])?pr.sport:'body');
}
function dayTypeField(c){
 const p=c.plan,k=(p.dt&&p.dt[UI.d])||'';
 return fld('نوع این روز',`<select data-gf-plan="day-type"><option value="">پیش‌فرض (${esc((SPORTS[c.sport]||SPORTS.body).n)})</option>${Object.keys(SPORTS).map(x=>`<option value="${x}"${x===k?' selected':''}>${SPORTS[x].n}</option>`).join('')}</select><p class="mut sm" style="margin-top:6px">مثلاً دو روز بدنسازی و یک روز هوازی یا کراس‌فیت. نوع روز، فهرست سیستم‌های تمرینی و حرکات پیشنهادی را برای همین روز (در همهٔ هفته‌ها) عوض می‌کند.</p>`);
}
A.setDayType=v=>{
 const c=C(),p=c.plan;p.dt=Array.isArray(p.dt)?p.dt:[];
 while(p.dt.length<p.days.length)p.dt.push(null);
 p.dt[UI.d]=(v&&SPORTS[v])?v:null;UI.nsys=null;
 if(typeof syncSes==='function'&&UI.cvc)syncSes();
 save();render();
};
/* ---------- WOD helpers ---------- */
function wodDefault(key){const sy=SYS[key]||SYS.wft;return Object.assign({cap:'',rounds:'',scheme:'',rest:'',sc:''},sy.wd||{},{mv:[]})}
function ensureWod(e){
 if(!e)return;
 if(!KIND[e.k])e.k=(SYS[e.sys]||SYS.st).k||'str';
 if(e.k==='wod'){if(!e.wod||typeof e.wod!=='object')e.wod=wodDefault(e.sys);if(!Array.isArray(e.wod.mv))e.wod.mv=[]}
}
const wodCols=sys=>sys==='wamrap'?['دور کامل','تکرار اضافه']:(['wemom','wtab','wdb','wint'].indexOf(sys)>=0?['دور تکمیل‌شده','تکرار دور آخر']:['دقیقه','ثانیه']);
function wodMin(e,x){
 const cap=num(e.wod&&e.wod.cap);
 if(['wamrap','wemom','wtab','wint'].indexOf(e.sys)>=0)return cap||0;
 const t=num(x.w)+num(x.r)/60;return t>0?t:cap;
}
function wodCard(e,i){
 ensureWod(e);
 const b=`c.plan.weeks.${UI.w}.${UI.d}.ex.${i}`,sp=SPORTS[dayKey()],key=e.sys||'wft',sy=SYS[key]||SYS.wft,W=e.wod;
 const opts=sp.sys.indexOf(key)<0?sp.sys.concat([key]):sp.sys;
 return `<div class="card ex wodc"><div class="rowb">${inp(b+'.name',e.name,{list:1,cls:'name',ph:'نام WOD (مثلاً Fran)'})}<div class="acts"><button data-gf-plan="move-up" data-gf-i="${i}">↑</button><button data-gf-plan="move-down" data-gf-i="${i}">↓</button><button class="x" data-gf-plan="delete-ex" data-gf-i="${i}">✕</button></div></div>
 <div class="g2" style="margin-top:10px">${fld('فرمت',`<select data-gf-plan="system" data-gf-i="${i}">${opts.map(o=>`<option value="${o}"${o===key?' selected':''}>${SYS[o].n}</option>`).join('')}</select>`)}<div class="f"><label>نوع</label><span class="chip">${KIND.wod.n}</span></div></div>
 <p class="mut sm" style="margin:-4px 0 10px">${sy.h}</p>
 <div class="g3">${fld('سقف زمان / مدت (دقیقه)',inp(b+'.wod.cap',W.cap,{n:1}))}${fld('تعداد دور',inp(b+'.wod.rounds',W.rounds,{n:1}))}${fld('استراحت بین دورها (ث)',inp(b+'.wod.rest',W.rest,{n:1}))}</div>
 ${fld('الگوی تکرار یا توضیح زمان‌بندی',inp(b+'.wod.scheme',W.scheme,{ph:'مثلاً 21-15-9 یا هر ۲ دقیقه'}))}
 <h3 style="font-size:15px;margin:10px 0 6px">حرکت‌ها</h3>
 ${W.mv.map((m,j)=>`<div class="wmv">${inp(b+'.wod.mv.'+j+'.n',m.n,{list:1,ph:'حرکت'})}${inp(b+'.wod.mv.'+j+'.r',m.r,{ph:'تکرار، متر یا کالری'})}${inp(b+'.wod.mv.'+j+'.w',m.w,{ph:'وزنه (Rx)'})}<span class="acts"><button data-gf-plan="wod-move-up" data-gf-i="${i}" data-gf-j="${j}">↑</button><button data-gf-plan="wod-move-down" data-gf-i="${i}" data-gf-j="${j}">↓</button><button class="x" data-gf-plan="wod-delete" data-gf-i="${i}" data-gf-j="${j}">✕</button></span></div>`).join('')||'<p class="mut sm" style="margin-bottom:6px">حرکتی اضافه نشده</p>'}
 <button class="btn sm" style="margin:4px 0 10px" data-gf-plan="wod-movement-add" data-gf-i="${i}">+ حرکت</button>
 ${fld('نسخهٔ سبک‌تر (Scaled)',inp(b+'.wod.sc',W.sc,{ph:'مثلاً بارفیکس کش‌دار، وزنه سبک‌تر'}))}
 <div style="margin-top:10px">${inp(b+'.note',e.note,{ph:'یادداشت (اختیاری)'})}</div></div>`;
}
A.wadd=i=>{const e=curEx()[i];ensureWod(e);e.wod.mv.push({n:'',r:'',w:''});save();render()};
A.wdel=(i,j)=>{const e=curEx()[i];e.wod.mv.splice(j,1);save();render()};
A.wmv=(i,j,d)=>{const a=curEx()[i].wod.mv,k=j+d;if(k<0||k>=a.length)return;const t=a[j];a[j]=a[k];a[k]=t;save();render()};
A.wodRx=id=>{const L=lg(),s=slot(L,id,0);s.rx=!s.rx;if(!L.start)L.start=Date.now();save();render()};
function wodBlock(e,L){
 ensureWod(e);
 const W=e.wod,sy=SYS[e.sys]||SYS.wft,arr=(L&&L.sets[e.id])||[],x=arr[0]||{},cols=wodCols(e.sys);
 let chips=`<span class="chip sys">${sy.n}</span>`;
 if(num(W.cap))chips+=`<span class="chip">${(e.sys==='wamrap'||e.sys==='wemom')?'مدت':'سقف زمان'} ${fa(num(W.cap))} دقیقه</span>`;
 if(num(W.rounds))chips+=`<span class="chip">${fa(num(W.rounds))} دور</span>`;
 if(W.scheme)chips+=`<span class="chip"><span dir="ltr">${esc(en(W.scheme))}</span></span>`;
 if(num(W.rest))chips+=`<span class="chip">استراحت ${fa(num(W.rest))} ثانیه</span>`;
 const mv=W.mv.filter(m=>m.n||m.r||m.w).map(m=>`<div class="wmvs"><b>${esc(m.n||'')}</b><span dir="auto">${esc([m.r,m.w].filter(Boolean).join(' · '))}</span></div>`).join('');
 return `<div class="rowb"><b style="font-size:16px">${esc(e.name||'WOD')}</b></div><div class="wrap">${chips}</div>${mv?`<div class="wml">${mv}</div>`:''}${W.sc?`<p class="mut sm"><b>Scaled:</b> ${esc(W.sc)}</p>`:''}${e.note?`<p class="mut sm">${esc(e.note)}</p>`:''}
 <div class="shead"><span></span><span>${cols[0]}</span><span>${cols[1]}</span><span></span></div>
 <div class="srow"><span class="si">نتیجه</span><input data-n="1" inputmode="decimal" value="${x.w===undefined||x.w===''?'':esc(x.w)}" data-gf-athlete="set-value" data-gf-id="${esc(e.id)}" data-gf-i="0" data-gf-field="w"><input data-n="1" inputmode="decimal" value="${x.r===undefined||x.r===''?'':esc(x.r)}" data-gf-athlete="set-value" data-gf-id="${esc(e.id)}" data-gf-i="0" data-gf-field="r"><button class="ck ${x.d?'on':''}" data-gf-athlete="tick" data-gf-id="${esc(e.id)}" data-gf-i="0" aria-label="ثبت">✓</button></div>${energyTimingRow(e,L,0,x,'مدت کل WOD (تقریبی؛ شامل ریکاوری‌های داخلی)')}
 <div class="wrap" style="margin-top:8px"><button class="tb ${x.rx?'on':''}" data-gf-athlete="wod-rx" data-gf-id="${esc(e.id)}">Rx</button><span class="mut sm">اگر دقیقاً طبق دستور (وزنه و حرکت) انجام دادی Rx را روشن کن</span></div>`;
}
const exCardX=(e,i)=>kindOf(e)==='wod'?wodCard(e,i):exCard0(e,i);
const exBlockX=(e,L)=>kindOf(e)==='wod'?wodBlock(e,L):exBlock0(e,L);
function pdfParamsX(e,src,wi){
 if(kindOf(e)!=='wod')return pdfParams0(e,src,wi);
 ensureWod(e);const W=e.wod,sy=SYS[e.sys]||SYS.wft,ch=[],c=t=>ch.push(`<span class="pc">${t}</span>`);
 c(esc(sy.n));
 if(num(W.cap))c(((e.sys==='wamrap'||e.sys==='wemom')?'مدت ':'سقف ')+fa(num(W.cap))+' دقیقه');
 if(num(W.rounds))c(fa(num(W.rounds))+' دور');
 if(W.scheme)c(`<span dir="ltr">${esc(en(W.scheme))}</span>`);
 if(num(W.rest))c('استراحت '+fa(num(W.rest))+' ث');
 const mv=W.mv.filter(m=>m.n).map(m=>`<div>${esc((m.r?m.r+' ':'')+m.n+(m.w?' ('+m.w+')':''))}</div>`).join('');
 return ch.join('')+(mv?`<div class="pnote">${mv}</div>`:'')+(W.sc?`<div class="pnote">Scaled: ${esc(W.sc)}</div>`:'');
}
A.addWod=()=>{
 const w=WODS[+($('#wodSel')||{}).value];if(!w)return;
 const e=newEx(w.f,'');e.name=w.n;
 e.wod=Object.assign(wodDefault(w.f),{cap:w.cap||'',rounds:w.rounds||'',scheme:w.scheme||'',rest:w.rest||'',sc:''},{mv:w.mv.map(m=>({n:m[0],r:m[1]||'',w:m[2]||''}))});
 e.note=w.note||'';curEx().push(e);save();render();toast('WOD «'+w.n+'» اضافه شد');
};
A.addCardio=()=>{
 const p=CPRE[+($('#carSel')||{}).value];if(!p)return;
 const e=newEx(p.sys,'');e.name=p.name;Object.assign(e,p.d||{});if(p.note)e.note=p.note;curEx().push(e);save();render();toast('جلسهٔ هوازی اضافه شد');
};
function wodPicker(){
 const gs=[];WODS.forEach((w,i)=>{let g=gs.find(x=>x.g===w.g);if(!g)gs.push(g={g:w.g,l:[]});g.l.push([i,w])});
 return `<div class="card"><h3>WOD آماده</h3><p class="mut sm" style="margin-bottom:8px">بنچمارک‌های معروف کراس‌فیت با وزنه‌های Rx (مرد/زن). بعد از افزودن، همه‌چیز قابل ویرایش است.</p>${fld('انتخاب WOD',`<select id="wodSel">${gs.map(g=>`<optgroup label="${esc(g.g)}">${g.l.map(([i,w])=>`<option value="${i}">${esc(w.n)} — ${esc((SYS[w.f]||{}).n||'')}</option>`).join('')}</optgroup>`).join('')}</select>`)}<button class="btn pri" style="margin:0" data-gf-plan="wod-add">+ افزودن WOD</button></div>`;
}
function cardioPicker(){
 return `<div class="card"><h3>جلسهٔ هوازی آماده</h3>${fld('انتخاب',`<select id="carSel">${CPRE.map((p,i)=>`<option value="${i}">${esc(p.n)}</option>`).join('')}</select>`)}<button class="btn pri" style="margin:0" data-gf-plan="cardio-add">+ افزودن</button></div>`;
}
function dayExtras(c){
 const k=dayKey();let h='';
 if(k==='cf'||k==='fit'||k==='grp')h+=wodPicker();
 if(k==='cardio'||k==='cf'||k==='grp'||k==='fit')h+=cardioPicker();
 return h;
}
/* ---------- sanitising plans that arrive from files or old backups ---------- */
const WSTR=(v,n)=>itStr(v==null?'':String(v),n||80);
function cleanDay(day){
 if(!day||!Array.isArray(day.ex))return;
 day.ex.forEach(e=>{
  if(!e||typeof e!=='object')return;
  ensureWod(e);
  if(e.k==='wod'){
   const w=e.wod;
   e.wod={cap:WSTR(w.cap,10),rounds:WSTR(w.rounds,10),scheme:WSTR(w.scheme,80),rest:WSTR(w.rest,10),sc:WSTR(w.sc,160),mv:(Array.isArray(w.mv)?w.mv:[]).slice(0,40).map(m=>({n:WSTR(m&&m.n,80),r:WSTR(m&&m.r,40),w:WSTR(m&&m.w,40)}))};
  }
  if(e.blk&&BLK.indexOf(e.blk)<0)e.blk='';
 });
}
function cleanPlanX(p){
 if(!p||typeof p!=='object')return;
 if(Array.isArray(p.dt))p.dt=p.dt.slice(0,14).map(v=>(typeof v==='string'&&SPORTS[v])?v:null);else delete p.dt;
 (p.weeks||[]).forEach(w=>(w||[]).forEach(cleanDay));
}
const BLK=['گرم‌کردن','بدنه اصلی','فینیشر','سردکردن'];
function normTrainX(){
 if(!TX_READY)return;
 if(typeof normClasses==='function')normClasses();
 (DB.clients||[]).forEach(c=>c.plan&&cleanPlanX(c.plan));
 if(DB.student&&DB.student.plan)cleanPlanX(DB.student.plan);
}
/* ---------- scroll helpers ---------- */
function sheetSig(){const m=UI.mb;return m?JSON.stringify([m.slot,m.t,m.q,m.kmin,m.kmax,m.pmin,m.cmax,m.fmax,m.sort,m.sysOff]):(UI.pdf?'pdf':'')}
