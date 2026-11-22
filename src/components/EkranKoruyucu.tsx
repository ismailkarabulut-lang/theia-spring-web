import React, { useEffect, useRef } from 'react';

/**
 * Ekran koruyucu kaplaması (Patron 21.11).
 * Kaynak dosya: `public/ekran-koruyucu.html` — sandıktaki HTML'in BİREBİR kopyası, değiştirilmez.
 * Davranış: açılışta tam ekran, çıkış yalnız ESC. Süre/otomatik kapanma YOK.
 *
 * TUZAK (21.11, ölçüldü): kokpit her saniye yeniden çiziliyor (saat/telemetri). `onKapat`
 * doğrudan bağımlılık verilirse effect her saniye sökülüp yeniden kurulur; temizlikteki
 * `exitFullscreen` tam ekrandan çıkarır, `fullscreenchange` de kaplamayı kapatır → "⚡'ye basınca
 * ana ekrana atıyor". Çözüm: effect BİR kez kurulur (boş bağımlılık), callback ref'te tutulur.
 */
interface EkranKoruyucuProps {
  onKapat: () => void;
}

export const EkranKoruyucu: React.FC<EkranKoruyucuProps> = ({ onKapat }) => {
  const kapatRef = useRef(onKapat);
  kapatRef.current = onKapat;

  useEffect(() => {
    let kapandi = false;
    let tamEkranaGirdi = false; // tam ekrana gerçekten girdik mi? (ilk istek reddedilebilir)

    const kapat = () => {
      if (kapandi) return;
      kapandi = true;
      if (document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => {});
      }
      kapatRef.current();
    };

    // Tam ekran: kullanıcı ⚡'ye bastığı için tarayıcı isteği kabul eder.
    document.documentElement.requestFullscreen?.().catch(() => {
      /* izin verilmezse kaplama yine pencereyi kaplar */
    });

    const tus = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        kapat();
      }
    };
    // ESC'yi tarayıcı yutup tam ekrandan kendisi çıkarsa kaplama da kapansın.
    // Yalnız BİR KEZ tam ekrana girdiysek — ilk reddedilen istek bizi kapatmasın.
    const tamEkranDegisti = () => {
      if (document.fullscreenElement) {
        tamEkranaGirdi = true;
      } else if (tamEkranaGirdi) {
        kapat();
      }
    };

    window.addEventListener('keydown', tus, true);
    document.addEventListener('fullscreenchange', tamEkranDegisti);
    return () => {
      window.removeEventListener('keydown', tus, true);
      document.removeEventListener('fullscreenchange', tamEkranDegisti);
    };
    // BİR KEZ — kokpit her saniye yeniden çiziliyor; bağımlılık verilirse döngüye girer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="fixed inset-0 z-[9999] bg-black" role="dialog" aria-modal="true" aria-label="Ekran koruyucu">
      <iframe
        src="/ekran-koruyucu.html"
        title="Theia Ekran Koruyucu"
        /* sandbox: sayfanın kendi tam ekran isteği bizim ESC yönetimimizi ezmesin */
        sandbox="allow-scripts allow-same-origin"
        className="w-full h-full block border-0"
      />
    </div>
  );
};
