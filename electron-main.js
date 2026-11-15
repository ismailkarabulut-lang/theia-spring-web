/**
 * Theia Kokpit · Electron ana süreç
 *
 * Yaptığı iş: Express sunucusunu (server.js) kendi içinde başlatır, hazır olmasını
 * bekler, sonra o adresi kendi penceresinde açar. Yani uygulama tarayıcıya muhtaç
 * değil; çift tıklayınca pencere gelir, arkasında sunucu kendi çalışır.
 */
import { app, BrowserWindow, Menu, shell, dialog } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.THEIA_WEB_PORT || 8791);
const ADRES = `http://127.0.0.1:${PORT}`;

// Yazılabilir veri klasörü: paket içi (asar) salt-okunur, bu yüzden kullanıcı verisi.
process.env.THEIA_DATA_DIR = path.join(app.getPath('userData'), 'data');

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

  pencereRef.once('ready-to-show', () => pencereRef.show());
  pencereRef.on('closed', () => {
    pencereRef = null;
  });

  // Dış bağlantılar tarayıcıda açılsın, uygulamanın içinde gezinmesin.
  pencereRef.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http')) shell.openExternal(url);
    return { action: 'deny' };
  });

  pencereRef.loadURL(ADRES);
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
