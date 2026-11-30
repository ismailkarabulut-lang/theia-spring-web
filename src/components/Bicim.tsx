import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';

/* SOHBET ve İÇ SES ortak biçimlendirici (Patron 30.11: iki ekran aynı dili konuşsun).
   Kalın, satır içi kod, madde, başlık ve ``` kod blokları. Ağır markdown kütüphanesi yok. */

/** Hermes'in kendi teknik ambalajını görünümden ayıklar (Patron 29.11: okuma akışını bozuyordu).
 *  İçerik kaybı YOK: yalnız ajan protokol etiketleri ve JSON başlıkları gizlenir, kullanıcının
 *  yazdığı asıl mesaj ortaya çıkar. Ölçüm: bu oturumda 17 kullanıcı mesajının 2'si ambalajlıydı. */
export function temizMetin(s: string): string {
  let t = s || '';
  t = t.replace(/\[OUT-OF-BAND USER MESSAGE[^\]]*\]\s*([\s\S]*?)\s*\[\/OUT-OF-BAND USER MESSAGE\]/g, '$1');
  t = t.replace(/Gateway message origin \(JSON data[^\n]*\):\s*\n?\{[^\n]*\}\s*\n?Do not guess a reply destination[^\n]*\n?/g, '');
  t = t.replace(/\[PRIOR CONTEXT[\s\S]*?\[END OF PRIOR CONTEXT[^\]]*\]\s*/g, '');
  t = t.replace(/\[CONTEXT COMPACTION[\s\S]*?--- END OF CONTEXT SUMMARY[^\n]*---\s*/g, '');
  return t.trim();
}

/** Satır biçimlendirici: **kalın**, `kod`, "- " madde, "### " başlık. */
const SatirBicim: React.FC<{ metin: string }> = ({ metin }) => {
  const satirlar = metin.split('\n');
  return (
    <>
      {satirlar.map((s, i) => {
        const kalin = (t: string) => {
          const p = t.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
          return p.map((x, k) => {
            if (x.startsWith('**') && x.endsWith('**')) return <b key={k} className="text-white font-semibold">{x.slice(2, -2)}</b>;
            if (x.startsWith('`') && x.endsWith('`')) return <code key={k} className="rounded border border-white/10 bg-white/[0.06] px-1 py-[1px] text-[13px] text-white/85">{x.slice(1, -1)}</code>;
            return <React.Fragment key={k}>{x}</React.Fragment>;
          });
        };
        if (!s.trim()) return <div key={i} className="h-3" />;
        if (/^#{1,4}\s/.test(s)) {
          return <h4 key={i} className="mt-5 mb-2 text-[11.5px] font-semibold uppercase tracking-[0.14em] text-[#FFD689]/80">{s.replace(/^#{1,4}\s/, '')}</h4>;
        }
        if (/^\s*[-•]\s+/.test(s)) {
          return (
            <div key={i} className="mb-1 flex gap-2.5 pl-1">
              <span className="mt-[9px] h-[3px] w-[3px] shrink-0 rounded-full bg-white/35" />
              <span className="flex-1">{kalin(s.replace(/^\s*[-•]\s+/, ''))}</span>
            </div>
          );
        }
        if (/^\s*\d+[.)]\s+/.test(s)) {
          return (
            <div key={i} className="mb-1 flex gap-2.5 pl-1">
              <span className="shrink-0 text-[13px] text-white/40">{s.match(/^\s*(\d+)/)![1]}.</span>
              <span className="flex-1">{kalin(s.replace(/^\s*\d+[.)]\s+/, ''))}</span>
            </div>
          );
        }
        return <p key={i} className="mb-3">{kalin(s)}</p>;
      })}
    </>
  );
};

/** Kod bloğu — ``` ile ayrılmış bloklar okunabilir kutuya düşer, dilleri etiketlenir. */
const KodBlok: React.FC<{ kod: string; dil: string }> = ({ kod, dil }) => {
  const [kopya, setKopya] = useState(false);
  return (
    <div className="mb-4 overflow-hidden rounded-lg border border-white/10 bg-black/60">
      <div className="flex items-center gap-2 border-b border-white/[0.07] px-3 py-1.5">
        <span className="text-[10px] tracking-[0.14em] text-white/30">{dil || 'KOD'}</span>
        <button
          onClick={async () => { try { await navigator.clipboard.writeText(kod); setKopya(true); setTimeout(() => setKopya(false), 1400); } catch { /* yok say */ } }}
          className="ml-auto flex items-center gap-1 text-[10.5px] text-white/30 hover:text-white/70"
        >
          {kopya ? <><Check className="h-2.5 w-2.5" /> alındı</> : <><Copy className="h-2.5 w-2.5" /> kopyala</>}
        </button>
      </div>
      <pre className="overflow-x-auto px-3.5 py-3 text-[12.5px] leading-[1.6] text-white/80"><code>{kod}</code></pre>
    </div>
  );
};

/** Gövde: ``` bloklarını ayır, gerisini satır satır biçimlendir. */
export const Bicim: React.FC<{ metin: string }> = ({ metin }) => {
  const parcalar = metin.split('```');
  return (
    <>
      {parcalar.map((p, i) => {
        if (i % 2 === 1) {
          const satir = p.replace(/^\n/, '').split('\n');
          let dil = '';
          if (satir.length && /^[A-Za-z0-9+#._-]{1,14}$/.test((satir[0] || '').trim())) { dil = satir[0].trim(); satir.shift(); }
          return <KodBlok key={i} kod={satir.join('\n').replace(/\n$/, '')} dil={dil} />;
        }
        return p.trim() ? <SatirBicim key={i} metin={p} /> : null;
      })}
    </>
  );
};

