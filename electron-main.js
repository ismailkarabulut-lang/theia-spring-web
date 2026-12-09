/**
 * Theia Kokpit · Electron ana süreç
 *
 * Yaptığı iş: Express sunucusunu (server.js) kendi içinde başlatır, hazır olmasını
 * bekler, sonra o adresi kendi penceresinde açar. Yani uygulama tarayıcıya muhtaç
 * değil; çift tıklayınca pencere gelir, arkasında sunucu kendi çalışır.
 */
import { app, BrowserWindow, Menu, shell, dialog } from 'electron';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const KOK = path.dirname(fileURLToPath(import.meta.url));

/* 08.12: açılışta 'GPU process isn't usable' ile FATAL çöküyordu (ölçüldü:
   error_code=1002, SIGTRAP). Arayüz CSS/SVG — yazılım çizimi yeterli. */
// app.disableHardwareAcceleration();  // GEÇİCİ KAPALI: 3B haritayı (WebGL) öldürüyor

/* 08.12: KDE/Wayland oturumunda pencere hiç görünmüyordu — süreç ayaktaydı, sayfa
   yükleniyordu (başlık: Cognitive Cockpit) ama ekranda pencere yoktu. X11 (Xwayland)
   ile pencere geliyor: ölçüm 1440x900+240+63 'Cognitive Cockpit'. */
/* NOT (ölçüldü): appendSwitch('ozone-platform') işe YARAMIYOR — pencere yine gelmiyor
   (xwininfo'da yok). Etkili yol komut satırı argümanı; başlatıcı betik onu veriyor:
   ~/araclar/kokpit-baslat.sh --ozone-platform=x11 */
const PORT = Number(process.env.THEIA_WEB_PORT || 8791);
/* Ölçüm için adres geçersiz kılınabilir (09.12): THEIA_ADRES=…/sistem.html gibi.
   Verilmezse davranış aynı: kök adres. */
const ADRES = process.env.THEIA_ADRES || `http://127.0.0.1:${PORT}`;

/* Dahili mikrofonun analog kazancı %100'deyken ses karta girerken doyuyor (ölçüm 19.11:
   sessiz odada bile tepe 0 dB, kayıtlarda binlerce kırpık örnek). PulseAudio/ALSA bir
   noktada kendi kendine %100'e dönebiliyor; her açılışta %28'e sabitliyoruz. */
function mikrofonKazanciniSabitle() {
  execFile('sh', ['-c',
    'pactl set-source-volume "$(pactl get-default-source)" 28% 2>/dev/null; amixer -q sset Capture 28% 2>/dev/null'],
    () => { /* araç yoksa sessiz geç */ });
}

// Yazılabilir veri klasörü TEK olmalı (Patron 19.11): systemd servisi `theia-web` konumları
// proje içindeki data/ klasörüne yazıyor (server.js: VERI_DIR = THEIA_DATA_DIR || KOK/data).
// Uygulama ayrı bir klasör (userData) kullanırsa aynı harita iki yerde tutulur; elle taşınan
// konumlar bir açılışta görünür, diğerinde kaybolur. Paketlenmiş (asar) kurulumda proje içi
// klasör salt-okunur olduğu için yalnız o durumda kullanıcı verisine düşülür.
process.env.THEIA_DATA_DIR = process.env.THEIA_DATA_DIR ||
  (app.isPackaged ? path.join(app.getPath('userData'), 'data') : path.join(KOK, 'data'));

let pencereRef = null;
let sunucuHazir = false;

/** Sunucu hazır olana kadar yoklar; varsayılan 15 sn, kısa denemede 1 sn. */
async function sunucuyuBekle(deneme = 60) {
  for (let i = 0; i < deneme; i += 1) {
    try {
      const yanit = await fetch(`${ADRES}/`, { method: 'GET' });
      if (yanit.status < 500) return true;
    } catch {
      /* henüz açılmamış */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

async function sunucuyuBaslat() {
  // Zaten çalışan bir Theia sunucusu varsa (ör. systemd servisi) onu kullan,
  // ikinci kez 8791'i açmaya çalışıp çakışma üretme.
  if (await sunucuyuBekle(4)) {
    sunucuHazir = true;
    return true;
  }
  try {
    await import('./server.js');
    sunucuHazir = await sunucuyuBekle();
  } catch (hata) {
    sunucuHazir = false;
    dialog.showErrorBox('Sunucu başlatılamadı', String(hata));
  }
  return sunucuHazir;
}

function pencereAc() {
  pencereRef = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: '#08090c',
    title: 'Theia Kokpit',
    show: false,
    autoHideMenuBar: true,
    icon: path.join(KOK, 'build', 'icon.png'),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  pencereRef.once('ready-to-show', () => {
    pencereRef.show();
    pencereRef.focus();
    pencereRef.moveTop();
  });
  /* 09.12 ölçümü: masaüstü ikonundan açılınca pencere OLUŞUYOR ama öne gelmiyor
     (Telegram'ın arkasında kalıyordu). Xwayland odağı vermiyor → kısa bir öne-alma dürtmesi. */
  pencereRef.webContents.on('did-finish-load', () => {
    try {
      pencereRef.setAlwaysOnTop(true);
      pencereRef.show();
      pencereRef.focus();
      setTimeout(() => {
        try { pencereRef.setAlwaysOnTop(false); pencereRef.focus(); } catch { /* pencere kapanmış olabilir */ }
      }, 1200);
    } catch { /* yoksay */ }
  });
  pencereRef.on('closed', () => {
    pencereRef = null;
  });

  // Dış bağlantılar tarayıcıda açılsın, uygulamanın içinde gezinmesin.
  pencereRef.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http')) shell.openExternal(url);
    return { action: 'deny' };
  });

  /* Mikrofon kazancını HER açılışta sabitle (Patron 19.11): dahili mikrofonun analog
     kazancı %100'deyken ses karta girerken doyuyor; PulseAudio/ALSA bir noktada %100'e
     dönebiliyor (ölçüldü: 23:42 kaydı kırpılmış). Pencere açılmadan önce ayarla. */
  mikrofonKazanciniSabitle();
  pencereRef.loadURL(ADRES);

  /* Kara ekran koruması (Patron 19.11): sayfa bir kez yüklenemezse pencere boş kalıyordu.
     Yükleme hatasında 2 sn sonra yeniden dene (en çok 5 kez). */
  let yenidenDeneme = 0;
  pencereRef.webContents.on('did-fail-load', (_e, kod, aciklama, adres, anaCerceve) => {
    if (!anaCerceve) return;
    if (yenidenDeneme >= 5) { console.error('[kokpit] yükleme başarısız:', kod, aciklama); return; }
    yenidenDeneme++;
    setTimeout(() => { try { pencereRef.loadURL(ADRES); } catch { /* yok say */ } }, 2000);
  });
  pencereRef.webContents.on('did-finish-load', () => { yenidenDeneme = 0; });
}

/* TEK ÖRNEK KİLİDİ (Patron 19.11): ikinci kez tıklanınca siyah pencere açılıyordu.
   Artık ikinci çağrı yeni pencere açmaz, var olanı öne getirir. */
const tekKilit = app.requestSingleInstanceLock();
if (!tekKilit) {
  app.quit();
} else {
  app.on('second-instance', () => {
    try {
      if (pencereRef && !pencereRef.isDestroyed()) {
        if (pencereRef.isMinimized()) pencereRef.restore();
        pencereRef.show();
        pencereRef.focus();
      }
    } catch { /* yok say */ }
  });
}

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  const hazir = await sunucuyuBaslat();
  pencereAc();
  if (!hazir && pencereRef) {
    pencereRef.webContents.once('did-finish-load', () => {
      dialog.showMessageBox(pencereRef, {
        type: 'warning',
        title: 'Sunucu yanıt vermedi',
        message: `Yerel sunucu (${ADRES}) açılmadı.`,
        detail: 'Arayüz görünür ama veriler boş kalabilir. Terminalde "npm run server" ile deneyin.',
      });
    });
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) pencereAc();
  });
});

app.on('window-all-closed', () => {
  app.quit();
});
