/**
 * Cognitive Cockpit - Telemetry & Parsing Utilities
 * Implements strict Turkish numerical notation, telemetry health evaluations,
 * and command console parsing.
 */

export interface NodeData {
  id: string;
  name: string;
  role: string;
  status: 'ok' | 'warn' | 'bad';
  cpuUsage: number; // percentage 0-100
  memUsage: number; // percentage 0-100
  latencyMs: number; // ms
  throughputKb: number; // KB/s
  uptimeSec: number;
  lastSync: string;
  errorCount: number;
  ip: string;
  port: number;
}

export interface SecurityEvent {
  id: string;
  timestamp: string;
  severity: 'bad' | 'warn' | 'ok';
  code: string;
  source: string;
  targetNode: string;
  description: string;
  actionTaken: string;
}

export interface AggregateMetrics {
  totalNodes: number;
  activeNodes: number;
  warningNodes: number;
  criticalNodes: number;
  avgLatencyMs: number;
  totalThroughputKb: number;
  avgCpuPercent: number;
  avgMemPercent: number;
  healthIndexPercent: number;
}

/**
 * Formats numbers in strict Turkish locale convention:
 * Thousands separator: '.'
 * Decimal separator: ','
 * Appends standard unit string if provided.
 */
export function formatTurkishNumber(
  value: number,
  unit?: string,
  decimals: number = 2
): string {
  if (isNaN(value)) {
    return unit ? `0,00 ${unit}` : '0,00';
  }

  // Round according to requested decimals
  const factor = Math.pow(10, decimals);
  const rounded = Math.round(value * factor) / factor;

  const parts = rounded.toFixed(decimals).split('.');
  const integerPart = parts[0];
  const decimalPart = parts[1];

  // Insert '.' as thousands separator
  const formattedInteger = integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');

  const formattedNumber =
    decimals > 0 && decimalPart !== undefined
      ? `${formattedInteger},${decimalPart}`
      : formattedInteger;

  return unit ? `${formattedNumber} ${unit}` : formattedNumber;
}

/**
 * Evaluates node health according to cognitive cockpit thresholds
 */
export function evaluateNodeHealth(
  cpuPercent: number,
  memPercent: number,
  errorCount: number
): 'ok' | 'warn' | 'bad' {
  if (cpuPercent >= 92 || memPercent >= 95 || errorCount >= 10) {
    return 'bad';
  }
  if (cpuPercent >= 75 || memPercent >= 80 || errorCount >= 3) {
    return 'warn';
  }
  return 'ok';
}

/**
 * Aggregates cluster telemetry across nodes
 */
export function calculateAggregateTelemetry(nodes: NodeData[]): AggregateMetrics {
  if (!nodes || nodes.length === 0) {
    return {
      totalNodes: 0,
      activeNodes: 0,
      warningNodes: 0,
      criticalNodes: 0,
      avgLatencyMs: 0,
      totalThroughputKb: 0,
      avgCpuPercent: 0,
      avgMemPercent: 0,
      healthIndexPercent: 100,
    };
  }

  let totalCpu = 0;
  let totalMem = 0;
  let totalLatency = 0;
  let totalThroughput = 0;
  let active = 0;
  let warning = 0;
  let critical = 0;

  for (const n of nodes) {
    totalCpu += n.cpuUsage;
    totalMem += n.memUsage;
    totalLatency += n.latencyMs;
    totalThroughput += n.throughputKb;

    if (n.status === 'ok') active++;
    else if (n.status === 'warn') warning++;
    else if (n.status === 'bad') critical++;
  }

  const count = nodes.length;
  const avgCpu = totalCpu / count;
  const avgMem = totalMem / count;
  const avgLatency = totalLatency / count;

  // Health index: 100 - (critical * 25 + warning * 10)
  const healthRaw = 100 - (critical * 30 + warning * 12);
  const healthIndexPercent = Math.max(0, Math.min(100, healthRaw));

  return {
    totalNodes: count,
    activeNodes: active,
    warningNodes: warning,
    criticalNodes: critical,
    avgLatencyMs: avgLatency,
    totalThroughputKb: totalThroughput,
    avgCpuPercent: avgCpu,
    avgMemPercent: avgMem,
    healthIndexPercent,
  };
}

export interface TerminalOutputItem {
  id: string;
  timestamp: string;
  type: 'in' | 'out' | 'err' | 'warn' | 'sys';
  text: string;
}

/**
 * Parses and executes technical terminal commands
 */
export function parseAndExecuteCommand(
  rawInput: string,
  nodes: NodeData[],
  onNodeAction?: (action: 'reboot' | 'isolate' | 'diag', nodeId: string) => void
): { outputLines: string[]; isError: boolean; clearScreen?: boolean } {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { outputLines: [], isError: false };
  }

  const parts = trimmed.split(/\s+/);
  const command = parts[0].toLowerCase();
  const args = parts.slice(1);

  if (command === 'temizle' || command === 'clear') {
    return { outputLines: [], isError: false, clearScreen: true };
  }

  if (command === 'yardim' || command === 'help') {
    return {
      outputLines: [
        'KULLANILABİLİR KOMUTLAR:',
        '  yardim               - Bu komut listesini görüntüler',
        '  durum                - Küme ve telemetri durum özetini listeler',
        '  dugumler             - Aktif düğüm listesini ve sağlık skorlarını dökümler',
        '  ping <düğüm_id>      - Belirtilen düğüme 32-bayt sinyal paketi gönderir',
        '  yeniden-baslat <id>  - Hedef düğümü denetimli şekilde yeniden başlatır',
        '  izole-et <id>        - Düğümü güvenlik karantinasına alır',
        '  teshis               - Küme genelinde tam teşhis protokolü çalıştırır',
        '  arindir              - Önbellek ve geçici bellek tamponunu temizler',
        '  temizle              - Terminal çıktısını temizler',
      ],
      isError: false,
    };
  }

  if (command === 'durum' || command === 'status') {
    const agg = calculateAggregateTelemetry(nodes);
    return {
      outputLines: [
        `KÜME DURUMU: %${formatTurkishNumber(agg.healthIndexPercent, undefined, 1)} NOMİNAL SAĞLIK`,
        `AKTİF DÜĞÜMLER: ${agg.activeNodes}/${agg.totalNodes} | KRİTİK: ${agg.criticalNodes} | UYARI: ${agg.warningNodes}`,
        `ORTALAMA GECİKME: ${formatTurkishNumber(agg.avgLatencyMs, 'ms')}`,
        `TOPLAM VERİ AKIŞI: ${formatTurkishNumber(agg.totalThroughputKb, 'KB/s')}`,
        `ORTALAMA İŞLEMCİ: %${formatTurkishNumber(agg.avgCpuPercent, undefined, 1)} | BELLEK: %${formatTurkishNumber(agg.avgMemPercent, undefined, 1)}`,
      ],
      isError: false,
    };
  }

  if (command === 'dugumler' || command === 'nodes') {
    const lines = ['ID            ROL               DURUM       GECİKME    İŞLEMCİ   VERİ AKIŞI'];
    lines.push('--------------------------------------------------------------------------');
    for (const n of nodes) {
      const statusText = n.status === 'ok' ? 'NOMİNAL' : n.status === 'warn' ? 'UYARI  ' : 'KRİTİK ';
      const padId = n.id.padEnd(13);
      const padRole = n.role.padEnd(17);
      lines.push(
        `${padId} ${padRole} ${statusText}   ${formatTurkishNumber(n.latencyMs, 'ms').padEnd(10)} %${formatTurkishNumber(n.cpuUsage, undefined, 0).padEnd(6)} ${formatTurkishNumber(n.throughputKb, 'KB/s')}`
      );
    }
    return { outputLines: lines, isError: false };
  }

  if (command === 'ping') {
    const target = args[0]?.toUpperCase();
    if (!target) {
      return {
        outputLines: ['HATA PROTOKOLÜ: Hedef düğüm belirtilmedi. Örnek: ping NODE-ALPHA'],
        isError: true,
      };
    }
    const found = nodes.find(
      (n) => n.id.toUpperCase() === target || n.name.toUpperCase() === target
    );
    if (!found) {
      return {
        outputLines: [
          `HATA PROTOKOLÜ: '${target}' bulunamadı. Aktif düğümler için 'dugumler' komutunu kullanın.`,
        ],
        isError: true,
      };
    }
    return {
      outputLines: [
        `PAKET PROTOKOLÜ BAŞLATILDI: ${found.id} (${found.ip}:${found.port})`,
        `64 bayt paket iletildi: rtt min/avg/max = ${formatTurkishNumber(found.latencyMs * 0.9, 'ms')} / ${formatTurkishNumber(found.latencyMs, 'ms')} / ${formatTurkishNumber(found.latencyMs * 1.15, 'ms')}`,
        `PAKET KAYBI: %0,0 - SİNYAL BÜTÜNLÜĞÜ DOĞRULANDI`,
      ],
      isError: false,
    };
  }

  if (command === 'yeniden-baslat' || command === 'reboot') {
    const target = args[0]?.toUpperCase();
    if (!target) {
      return {
        outputLines: ['HATA PROTOKOLÜ: Yeniden başlatılacak düğüm belirtilmedi. Örnek: yeniden-baslat NODE-ALPHA'],
        isError: true,
      };
    }
    const found = nodes.find((n) => n.id.toUpperCase() === target);
    if (!found) {
      return {
        outputLines: [`HATA PROTOKOLÜ: Düğüm '${target}' bulunamadı.`],
        isError: true,
      };
    }
    if (onNodeAction) onNodeAction('reboot', found.id);
    return {
      outputLines: [
        `KOMUT İŞLENDİ: ${found.id} yeniden başlatma sinyali gönderildi.`,
        `ÇEKİRDEK İŞLEMLERİ ASKIYA ALINDI -> TELEMETRİ SIFIRLANIYOR...`,
        `İŞLEM BAŞARILI: ${found.id} 1.200 ms içinde senkronize olacak.`,
      ],
      isError: false,
    };
  }

  if (command === 'izole-et' || command === 'isolate') {
    const target = args[0]?.toUpperCase();
    if (!target) {
      return {
        outputLines: ['HATA PROTOKOLÜ: İzole edilecek düğüm belirtilmedi.'],
        isError: true,
      };
    }
    const found = nodes.find((n) => n.id.toUpperCase() === target);
    if (!found) {
      return {
        outputLines: [`HATA PROTOKOLÜ: Düğüm '${target}' bulunamadı.`],
        isError: true,
      };
    }
    if (onNodeAction) onNodeAction('isolate', found.id);
    return {
      outputLines: [
        `GÜVENLİK PROTOKOLÜ DEVREYE ALINDI: ${found.id} ağdan izole edildi.`,
        `TÜM DIŞ TRAFİK KESİLDİ - KARANTİNA MODU AKTİF.`,
      ],
      isError: false,
    };
  }

  if (command === 'teshis' || command === 'diagnostics') {
    return {
      outputLines: [
        'TAM KÜME TEŞHİSİ BAŞLATILDI...',
        '[OK] Çekirdek veri yolu voltajı ve saat sinyali nominal',
        '[OK] Aviyonik telemetri veri katmanı senkronize',
        '[OK] Kriptografik anahtar döngüsü geçerli',
        '[OK] Bellek tamponu parçalanma oranı: %1,8 (Optimal)',
        'TEŞHİS TAMAMLANDI: Herhangi bir yapısal anomali saptanmadı.',
      ],
      isError: false,
    };
  }

  if (command === 'arindir' || command === 'purge') {
    return {
      outputLines: [
        'ÖNBELLEK ARINDIRMA PROTOKOLÜ ÇALIŞTIRILDI...',
        '2.418 MB geçici telemetri tamponu serbest bırakıldı.',
        'SİSTEM YANIT SÜRESİ 1,4 ms İYİLEŞTİRİLDİ.',
      ],
      isError: false,
    };
  }

  return {
    outputLines: [
      `BİLİNMEYEN KOMUT: '${command}'. Geçerli komutları görmek için 'yardim' yazın.`,
    ],
    isError: true,
  };
}
