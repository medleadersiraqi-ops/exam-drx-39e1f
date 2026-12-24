# قاعة الامتحان

موقع أسئلة: يختار الطالب جامعته فيبدأ الامتحان، وتظهر النتيجة ومراجعة الأجوبة بعد إنهائه. بلا وقت وبلا تسجيل.

## التشغيل على جهازك

يحتاج Node 20 أو أحدث.

```bash
ADMIN_PASSWORD=اكتب-كلمة-مرورك npm start
```

الموقع: http://localhost:3000 ولوحة الأستاذ: http://localhost:3000/#admin
بدون `ADMIN_PASSWORD` تُولَّد كلمة مرور وتُطبع عند التشغيل. البيانات في مجلد `data`، وهو كل ما تحتاج نسخه احتياطياً.

## النشر على Netlify

[انشر الموقع بضغطة](https://app.netlify.com/start/deploy?repository=https://github.com/medleadersiraqi-ops/exam-drx): ينشئ نسخة من المستودع في حسابك ويسألك عن كلمة مرور الأستاذ.

أو اربط هذا المستودع نفسه:

1. ادخل Netlify بحساب GitHub الذي يملك هذا المستودع.
2. في Netlify: Add new site ← Import an existing project ← اختر المستودع. الإعدادات تُقرأ من `netlify.toml`.
3. في Site configuration ← Environment variables أضف `ADMIN_PASSWORD` (8 أحرف أو أكثر)، ثم أعد النشر.

السحب والإفلات في Netlify لا يكفي، لأنه لا يبني الخادم. البيانات تُحفظ في Netlify Blobs.

## أو على أي خادم

`npm start` مع `PORT` و`ADMIN_PASSWORD` و`DATA_DIR` على قرص دائم، وأمامه HTTPS.

## الملفات

- `core.js`: كل منطق الخادم (الجامعات، الأسئلة، دخول الأستاذ).
- `content.js`: امتحانات تُضاف تلقائياً مرة واحدة بعد النشر، ثم تُعدَّل من لوحة الأستاذ.
- `server.js`: تشغيل على Node. `netlify/functions/api.js`: تشغيل على Netlify.
- `public/`: واجهة الطالب والأستاذ.
- `npm test`: الاختبارات. `npm run demo`: صفحة تجريبية واحدة في `dist/demo.html`.

## حدود معروفة

- الموقع للتدريب: الأجوبة تصل إلى متصفح الطالب مع الأسئلة، ولا تُسجَّل أسماء أو درجات.
- حجم الامتحان الواحد مع صوره محدود بنحو 5 ميغابايت.
