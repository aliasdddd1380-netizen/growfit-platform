/* ===== anatomical body figure (front + back); every muscle is its own shape and can be coloured by training load ===== */
/* heat colour: violet (light load) -> magenta -> near-white lime (heavy load) */
const HEAT_STOPS=[[0,[38,38,38]],[.5,[198,244,50]],[1,[245,255,208]]];
function heatCol(a){
 if(!(a>0))return 'none';
 a=Math.min(1,a);let i=a<.5?0:1;const t=(a-HEAT_STOPS[i][0])/(HEAT_STOPS[i+1][0]-HEAT_STOPS[i][0]),c=HEAT_STOPS[i][1].map((v,k)=>Math.round(v+(HEAT_STOPS[i+1][1][k]-v)*t));
 return `rgba(${c[0]},${c[1]},${c[2]},${(.55+.45*a).toFixed(2)})`;
}
/* muscle shapes for the left half of the screen (x<150); the right half is the mirrored copy. [path, app muscle, persian name] */
const BODY_FRONT=[
 ['M130 97C118 99 106 104 99 112L106 122C116 114 126 110 137 108Z','پشت','ذوزنقه (بالا)'],
 ['M99 112C86 108 72 114 68 132C66 148 68 162 74 176C85 167 93 150 99 128Z','شانه','دلتوئید'],
 ['M150 122C138 117 118 118 103 128C97 142 99 160 108 172C122 184 140 184 150 177Z','سینه','سینه‌ای بزرگ'],
 ['M103 176C98 184 100 194 108 198L112 186C108 184 105 181 103 176ZM106 200C102 208 104 218 112 222L115 210C111 208 108 205 106 200Z','شکم','دندانه‌ای قدامی'],
 ['M148 184C142 183 136 184 133 187L133 205C139 207 145 207 148 205ZM148 209C142 208 136 209 133 211L133 229C139 231 145 231 148 229ZM148 233C142 232 136 233 133 235L133 253C139 255 145 255 148 253ZM148 257C142 256 136 257 133 259L134 277C139 279 145 279 148 277ZM148 281C143 280 138 281 135 283L136 300C141 302 145 302 148 300Z','شکم','راست شکمی'],
 ['M116 190C112 206 112 232 116 260C120 266 126 270 131 269L131 190C125 188 119 188 116 190Z','شکم','مایل شکمی'],
 ['M76 180C70 198 68 216 70 234L83 236C87 216 89 198 88 180C84 174 80 174 76 180Z','جلوبازو','دوسر بازو'],
 ['M72 240C64 262 56 296 52 326L59 332C68 312 76 282 81 246Z','ساعد','ساعد (بیرون)'],
 ['M82 244C76 276 68 306 62 334L70 338C78 316 86 284 90 252Z','ساعد','ساعد (داخل)'],
 ['M102 338C100 388 104 430 112 464L121 464C115 430 116 396 122 352Z','چهارسر','پهن خارجی'],
 ['M123 354C117 396 116 436 121 466L133 466C138 432 138 392 135 354Z','چهارسر','راست رانی'],
 ['M138 404C145 424 143 452 135 472L127 468C130 450 134 426 138 404Z','چهارسر','پهن داخلی'],
 ['M149 348C146 380 143 408 139 430L135 404C135 382 137 362 142 348Z','نزدیک‌کننده','نزدیک‌کننده‌ها'],
 ['M100 322C108 330 118 340 126 354L120 360C112 348 104 338 98 330Z','چهارسر','ابتدای ران'],
 ['M114 492C112 524 114 566 118 612L125 610C127 566 127 524 125 492Z','ساق','درشت‌نی قدامی'],
 ['M106 502C100 530 104 562 109 584L115 566C113 542 113 520 115 502Z','ساق','دوقلو (کنار)'],
 ['M150 326L131 336L150 354Z','','لگن'],
 ['M113 464C113 478 133 478 133 464C130 460 116 460 113 464Z','','کشکک زانو'],
 ['M118 612C118 622 119 626 118 630L126 630C126 626 127 622 127 612Z','','مچ پا']
];
const BODY_BACK=[
 ['M150 92C136 98 114 104 98 114L106 142C120 160 136 182 150 216Z','پشت','ذوزنقه'],
 ['M99 112C86 108 72 114 68 132C66 148 68 162 74 176C85 167 93 150 99 128Z','شانه','دلتوئید (پشت)'],
 ['M106 138C100 152 104 168 112 174L129 168C125 150 117 142 106 138Z','پشت','فوق‌خاری و گرد'],
 ['M100 170C100 202 106 236 118 264L146 258C136 236 127 206 125 178C116 180 107 178 100 170Z','پشت','پهن‌ترین'],
 ['M150 224L134 227C132 246 134 264 138 282L150 286Z','کمر','راست‌کننده ستون'],
 ['M72 138C66 162 64 202 68 234L84 236C88 202 88 162 90 142C84 134 78 132 72 138Z','پشت‌بازو','سه‌سر بازو'],
 ['M72 240C64 262 56 296 52 326L59 332C68 312 76 282 81 246Z','ساعد','ساعد'],
 ['M82 244C76 276 68 306 62 334L70 338C78 316 86 284 90 252Z','ساعد','ساعد (داخل)'],
 ['M150 292C130 286 108 294 100 314C98 334 112 354 134 356C144 354 150 347 150 342Z','سرینی','سرینی بزرگ'],
 ['M100 298C106 288 120 284 134 290C124 294 112 300 106 314Z','سرینی','سرینی میانی'],
 ['M104 360C102 402 106 442 112 464L126 464C128 432 128 396 130 364Z','همسترینگ','دوسر رانی'],
 ['M132 364C134 402 138 438 135 464L128 464C130 432 128 402 131 368Z','همسترینگ','نیم‌وتری'],
 ['M128 482C139 498 141 530 133 562C129 576 125 581 122 584C118 560 118 520 128 482Z','ساق','دوقلو (داخل)'],
 ['M112 486C104 506 104 538 110 564C114 576 118 582 120 582C122 558 122 522 112 486Z','ساق','دوقلو (بیرون)'],
 ['M118 578C114 596 114 612 118 624L127 624C129 608 129 594 125 578Z','ساق','نعلی']
];
const BODY_SIL={
 head:'M127 44C127 26 137 12 150 12C163 12 173 26 173 44C173 62 163 76 150 76C137 76 127 62 127 44Z',
 neck:'M138 68L138 100C144 106 156 106 162 100L162 68Z',
 /* left halves, mirrored for the right side */
 torso:'M150 96C130 96 108 102 94 112L90 142C96 162 98 186 102 206C106 226 110 240 112 256C108 276 100 296 98 316C98 328 104 338 118 344L150 348Z',
 arm:'M72 112C62 118 58 136 58 160C56 190 54 216 52 240C46 270 40 306 36 336L33 346C29 362 27 382 30 398C36 410 52 410 57 396C61 380 61 362 59 344L61 338C65 310 73 276 79 242C83 216 89 186 93 152C95 140 93 126 89 114Z',
 leg:'M98 318C100 362 104 422 108 466C104 492 100 522 104 550C108 586 110 612 112 626L110 660C106 672 100 680 102 689L135 689C139 680 133 668 129 660L127 626C129 600 133 572 133 548C133 522 137 496 137 470C141 430 147 386 150 348Z'
};
const BODY_LEG=['چهارسر','همسترینگ','نزدیک‌کننده','ساق','سرینی'],BODY_LEGDECOR=['لگن','کشکک زانو','مچ پا','پشت زانو','شکاف سرینی'];
const BODY_WT='translate(-18 0) scale(1.12 1)';
function bodyMirror(d,wt){
 /* only M/C/L/Z commands are used; x' = 300 - (wt? 1.12*x-18 : x) */
 return d.replace(/(-?\d+\.?\d*)[ ,](-?\d+\.?\d*)/g,(m,x,y)=>{x=+x;const nx=300-(wt?1.12*x-18:x);return (Math.round(nx*100)/100)+' '+y})}
function bodyFig(sc){
 sc=sc||{};
 const tone='#C6F432',line='rgba(235,235,235,.4)';
 const MIR='translate(300 0) scale(-1 1)';
 const half=(L,mir)=>L.map(m=>{
  const a=m[1]?(sc[m[1]]||0):0,fill=a>0?heatCol(a):tone;
  const wt=(BODY_LEG.indexOf(m[1])>=0||BODY_LEGDECOR.indexOf(m[2])>=0),tf=mir?'':(wt?` transform="${BODY_WT}"`:''),dd=mir?bodyMirror(m[0],wt):m[0];
  return `<path d="${dd}"${tf} filter="url(#bmus)" fill="${fill}" stroke="${a>0?'rgba(255,255,255,.4)':line}" stroke-width=".9" stroke-linejoin="round"><title>${m[2]}</title></path><path d="${dd}"${tf} fill="url(#bsh)" pointer-events="none"/>`;
 }).join('');
 const sil=()=>{
  const h=(d,t)=>`<path d="${d}"${t?` transform="${t}"`:''}/><path d="${d}" transform="${MIR}${t?' '+t:''}"/>`;
  return `<g fill="url(#bbase)" stroke="rgba(226,226,226,.5)" stroke-width="1.2" stroke-linejoin="round"><path d="${BODY_SIL.neck}"/><path d="${BODY_SIL.head}"/>${h(BODY_SIL.torso)}${h(BODY_SIL.arm)}${h(BODY_SIL.leg,BODY_WT)}</g>`;
 };
 const face=back=>back?`<path d="M129 38C129 24 138 14 150 14C162 14 171 24 171 38C163 28 137 28 129 38Z" fill="#303030"/>`:`<g fill="none" stroke="rgba(235,235,235,.4)" stroke-width="1.2" stroke-linecap="round"><path d="M139 40Q144 37 148 40M152 40Q156 37 161 40M150 43L148 54Q150 56 152 54"/><path d="M142 63Q150 68 158 63"/></g><path d="M127 40C122 40 122 52 128 52M173 40C178 40 178 52 172 52" fill="none" stroke="rgba(226,226,226,.4)" stroke-width="1.1"/>`;
 const view=(L,back,ox)=>{
  const mus=`<g>${half(L)}</g><g>${half(L,1)}</g>`;
  const extra=back
   ?`<g fill="none" stroke="rgba(255,255,255,.14)" stroke-width="1"><path d="M150 98V350"/><path d="M122 176C132 190 142 205 150 222M178 176C168 190 158 205 150 222"/><path d="M104 330C120 338 140 340 150 340M196 330C180 338 160 340 150 340"/></g>`
   :`<g fill="none" stroke="rgba(255,255,255,.16)" stroke-width="1"><path d="M150 112V300"/><path d="M104 130C118 124 136 124 150 130M196 130C182 124 164 124 150 130"/><path d="M118 148C124 160 134 170 146 176M182 148C176 160 166 170 154 176"/><path d="M104 214C118 222 136 224 150 224M196 214C182 222 164 224 150 224"/></g>`;
  return `<g transform="translate(${ox} 0)">${sil()}${face(back)}${mus}${extra}</g>`;
 };
 return `<svg class="fig" viewBox="0 0 640 700" role="img" aria-label="نقشه فشار تمرین روی بدن"><defs><filter id="bmus" x="-8%" y="-8%" width="116%" height="116%" color-interpolation-filters="sRGB"><feGaussianBlur in="SourceAlpha" stdDeviation="2.4" result="b"/><feDiffuseLighting in="b" surfaceScale="6" diffuseConstant="1.05" lighting-color="#fff" result="d"><feDistantLight azimuth="225" elevation="52"/></feDiffuseLighting><feComposite in="d" in2="SourceAlpha" operator="in" result="d2"/><feSpecularLighting in="b" surfaceScale="6" specularConstant=".7" specularExponent="24" lighting-color="#fff" result="sp"><feDistantLight azimuth="225" elevation="52"/></feSpecularLighting><feComposite in="sp" in2="SourceAlpha" operator="in" result="sp2"/><feBlend in="SourceGraphic" in2="d2" mode="multiply" result="m"/><feComposite in="m" in2="sp2" operator="arithmetic" k1="0" k2="1" k3=".38" k4="0"/></filter><filter id="bmus2" x="-8%" y="-8%" width="116%" height="116%" color-interpolation-filters="sRGB"><feGaussianBlur in="SourceAlpha" stdDeviation="2.4" result="b"/><feDiffuseLighting in="b" surfaceScale="6" diffuseConstant="1.05" lighting-color="#fff" result="d"><feDistantLight azimuth="315" elevation="52"/></feDiffuseLighting><feComposite in="d" in2="SourceAlpha" operator="in" result="d2"/><feSpecularLighting in="b" surfaceScale="6" specularConstant=".7" specularExponent="24" lighting-color="#fff" result="sp"><feDistantLight azimuth="315" elevation="52"/></feSpecularLighting><feComposite in="sp" in2="SourceAlpha" operator="in" result="sp2"/><feBlend in="SourceGraphic" in2="d2" mode="multiply" result="m"/><feComposite in="m" in2="sp2" operator="arithmetic" k1="0" k2="1" k3=".38" k4="0"/></filter><linearGradient id="bsh" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#000" stop-opacity=".30"/><stop offset=".45" stop-color="#fff" stop-opacity=".10"/><stop offset="1" stop-color="#000" stop-opacity=".30"/></linearGradient><radialGradient id="bbase" cx=".5" cy=".4" r=".7"><stop offset="0" stop-color="#C6F432"/><stop offset="1" stop-color="#313131"/></radialGradient></defs>${view(BODY_FRONT,false,0)}${view(BODY_BACK,true,340)}<text x="150" y="698" text-anchor="middle" fill="#AAAAAA" font-size="14">جلو</text><text x="490" y="698" text-anchor="middle" fill="#AAAAAA" font-size="14">پشت</text></svg>`;
}
