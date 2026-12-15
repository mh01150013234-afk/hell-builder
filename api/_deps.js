// Libraries a catalog module is allowed to bring in.
//
// The builder pins the version, so a module asks for a library and never for a
// version of its own. Anything not on this list is rejected before the build
// starts, with the reason in Arabic. Each entry records where it came from and
// its licence, so a module's manifest can show its sources.
// Allow-list of libraries a module may bring in. A module asks for a library, the
// builder pins the version.
const ALLOWED = {
  'com.squareup.okhttp3:okhttp': {
    version: '4.12.0',
    license: 'Apache-2.0',
    source: 'https://github.com/square/okhttp',
    why: 'HTTP للاتصال بتليجرام'
  },
  'com.squareup.okio:okio': {
    version: '3.6.0',
    license: 'Apache-2.0',
    source: 'https://github.com/square/okio',
    why: 'تبعية لازمة لـ okhttp'
  },
  'com.squareup.okhttp3:okhttp-urlconnection': {
    version: '3.14.9',
    license: 'Apache-2.0',
    source: 'https://github.com/square/okhttp',
    why: 'واجهة قديمة لـ okhttp',
    conflictsWith: ['com.squareup.okhttp3:okhttp']
  },
  'dev.rikka.shizuku:api': {
    version: '13.1.5',
    license: 'Apache-2.0',
    source: 'https://github.com/RikkaApps/Shizuku',
    why: 'تشغيل أوامر شل بإذن المستخدم (لقطة الشاشة)'
  },
  'dev.rikka.shizuku:provider': {
    version: '13.1.5',
    license: 'Apache-2.0',
    source: 'https://github.com/RikkaApps/Shizuku',
    why: 'تبعية لازمة لشيزوكو'
  },
  'androidx.camera:camera-core': {
    version: '1.3.4',
    license: 'Apache-2.0',
    source: 'https://developer.android.com/jetpack/androidx/releases/camera',
    why: 'التقاط صورة من الكاميرا'
  },
  'androidx.camera:camera-camera2': {
    version: '1.3.4',
    license: 'Apache-2.0',
    source: 'https://developer.android.com/jetpack/androidx/releases/camera'
  },
  'androidx.camera:camera-lifecycle': {
    version: '1.3.4',
    license: 'Apache-2.0',
    source: 'https://developer.android.com/jetpack/androidx/releases/camera'
  },
  'androidx.work:work-runtime-ktx': {
    version: '2.9.0',
    license: 'Apache-2.0',
    source: 'https://developer.android.com/jetpack/androidx/releases/work',
    why: 'مهام متكررة في الخلفية'
  },
  'com.google.zxing:core': {
    version: '3.5.3',
    license: 'Apache-2.0',
    source: 'https://github.com/zxing/zxing',
    why: 'قراءة QR والباركود'
  },
  'com.github.mwiede:jsch': {
    version: '0.2.20',
    license: 'BSD-3-Clause',
    source: 'https://github.com/mwiede/jsch',
    why: 'اتصال SSH بالسيرفر'
  },
  'org.osmdroid:osmdroid-android': {
    version: '6.1.18',
    license: 'Apache-2.0',
    source: 'https://github.com/osmdroid/osmdroid',
    why: 'خريطة'
  }
};

module.exports = { ALLOWED };
