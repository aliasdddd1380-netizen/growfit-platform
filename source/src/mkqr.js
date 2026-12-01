// Bundles Kazuhiko Arase's MIT QR encoder (vendored in npm's qrcode-terminal) into one browser-safe IIFE.
const fs=require('fs'),path=require('path');
const dir='/opt/node22/lib/node_modules/npm/node_modules/qrcode-terminal/vendor/QRCode/';
const order=['QRMode','QRErrorCorrectLevel','QRMaskPattern','QRMath','QRPolynomial','QRBitBuffer','QR8bitByte','QRRSBlock','QRUtil','index'];
let out='/* QR encoder: (c) 2009 Kazuhiko Arase, MIT license, http://www.d-project.com/ */\nvar GFQR=(function(){var __m={};function __r(n){return __m[n.replace("./","")]}\n';
order.forEach(n=>{const s=fs.readFileSync(dir+n+'.js','utf8').replace(/^\/\/.*$/mg,'').replace(/require\((['"])\.\/([A-Za-z0-9]+)\1\)/g,'__r("$2")');out+='(function(){var module={exports:{}};var exports=module.exports;\n'+s+'\n__m["'+n+'"]=module.exports;})();\n'});
out+=`var QRCode=__m["index"],ECL=__m["QRErrorCorrectLevel"];
function matrix(text,lvl){var L=ECL[lvl||"M"];for(var t=1;t<=40;t++){try{var q=new QRCode(t,L);q.addData(text);q.make();var n=q.getModuleCount(),m=[];for(var r=0;r<n;r++){m.push([]);for(var c=0;c<n;c++)m[r].push(q.isDark(r,c))}return m}catch(e){if(t===40)throw e}}}
function svg(text,o){o=o||{};var m=matrix(text,o.ecc),n=m.length,q=4,s=n+q*2,d="";for(var r=0;r<n;r++)for(var c=0;c<n;c++)if(m[r][c])d+="M"+(c+q)+" "+(r+q)+"h1v1h-1z";return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+s+' '+s+'" shape-rendering="crispEdges"><rect width="'+s+'" height="'+s+'" fill="#fff"/><path d="'+d+'" fill="#000"/></svg>'}
return{matrix:matrix,svg:svg}})();\n`;
fs.writeFileSync(path.join(__dirname,'qr.js'),out);console.log('qr.js',out.length,'bytes');
