export interface ParsedLogSummary {
  lineCount: number;
  frameLines: number;
  medianMs: number | null;
  p95Ms: number | null;
  p99Ms: number | null;
  longestMs: number | null;
  over50Count: number;
  over100Count: number;
  submitSplitActive: boolean | null;
  askFirstActive: boolean | null;
  dstorageWorkers: number | null;
  pipelineBurstDetected: boolean;
  vramPressureDetected: boolean;
  refusedMemoryCount: number;
  findings: LogDiagnosis[];
  recommendedSwitches: Record<string, string>;
}

export interface LogDiagnosis {
  severity: 'critical' | 'warning' | 'nominal';
  title: string;
  detail: string;
  action: string;
}

export const SAMPLE_LOGS: Record<string, { label: string; description: string; content: string }> = {
  heavyCity: {
    label: 'Ağır Şehir Sahnesi (CPU Sınırı)',
    description: '8.000+ çizim çağrısı, gönderim iş parçacığı 36–48 ms, sık 50 ms üstü kareler',
    content: `# console=series-x build=release switches: VICTORY_RELAY=2 VICTORY_RELAY_COPY=1 VICTORY_THIN=1
2026-11-30T14:12:01Z INFO victory_hle::modules::dstorage: dstorage: workers (VICTORY_DSTORAGE_WORKERS, VICTORY_DSTORAGE_PRIORITY) workers=16 priority=-1
2026-11-30T14:13:10Z INFO victory_gpu::frame_times: median=38.4ms p95=54.2ms p99=69.8ms longest=88.1ms over50=14 over100=0
2026-11-30T14:13:11Z INFO victory_gpu::frame_times: median=41.2ms p95=58.7ms p99=74.0ms longest=94.5ms over50=19 over100=0
2026-11-30T14:13:12Z INFO victory_gpu::frame_times: median=39.6ms p95=52.1ms p99=67.3ms longest=81.0ms over50=12 over100=0
2026-11-30T14:13:12Z INFO victory_gpu::host: the relay per frame (VICTORY_RELAY=1): 28.4 flights landed in 12.1 landings`,
  },
  sceneStreaming: {
    label: 'Sahne Geçişi & Akış Takılması',
    description: 'Yüksek DirectStorage çekişmesi, 100 ms+ takılma zirveleri ve sayfa koruma yükü',
    content: `# console=series-x build=release switches: VICTORY_SUBMIT_SPLIT=1 VICTORY_ASK_FIRST=1 VICTORY_OFF_LINE=1 VICTORY_THIN=1
2026-11-30T14:20:02Z INFO victory_hle::modules::dstorage: dstorage: workers (VICTORY_DSTORAGE_WORKERS, VICTORY_DSTORAGE_PRIORITY) workers=24 priority=0
2026-11-30T14:21:05Z INFO victory_gpu::frame_times: median=33.8ms p95=72.4ms p99=148.0ms longest=312.5ms over50=11 over100=5
2026-11-30T14:21:06Z INFO victory_gpu::frame_times: median=34.1ms p95=64.9ms p99=126.2ms longest=184.0ms over50=8 over100=3
2026-11-30T14:21:06Z INFO victory_gpu::host: the thread that sends prepared submissions, per frame (VICTORY_SUBMIT_SPLIT): 31.2 sent, it worked 5.4 ms
2026-11-30T14:21:06Z INFO victory_gpu::host: the submissions' asking begun beside their first steps, per frame (VICTORY_ASK_FIRST=1): 30.8, 1.2`,
  },
  coldPipelines: {
    label: 'İlk Çalıştırma / Pipeline Derleme + VRAM',
    description: 'Yeni sahnede sürücü pipeline derlemesi ve 8 GB kartta bellek baskısı',
    content: `# console=series-s build=release switches: VICTORY_THIN=1 VICTORY_SUBMIT_SPLIT=1
2026-11-30T14:35:01Z INFO victory_gpu::frame_times: median=47.5ms p95=165.0ms p99=410.0ms longest=1240.0ms over50=22 over100=14
2026-11-30T14:35:02Z WARN victory_gpu::pipeline: pipeline compiled on draw path (cache miss)
2026-11-30T14:35:03Z WARN victory_gpu::resource: Failed to allocate upload buffer / VRAM near budget (99%)
2026-11-30T14:35:04Z INFO victory_gpu::frame_times: median=36.2ms p95=89.1ms p99=210.4ms longest=420.0ms over50=9 over100=4`,
  },
};

function parseFirstNumber(line: string, pattern: RegExp): number | null {
  const m = line.match(pattern);
  if (!m) return null;
  const val = Number.parseFloat(m[1]);
  return Number.isFinite(val) ? val : null;
}

export function parseVictoryLog(raw: string): ParsedLogSummary | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const lines = trimmed.split(/\r?\n/);
  const medians: number[] = [];
  const p95s: number[] = [];
  const p99s: number[] = [];
  let longestMs: number | null = null;
  let over50Count = 0;
  let over100Count = 0;
  let frameLines = 0;

  let submitSplitActive: boolean | null = null;
  let askFirstActive: boolean | null = null;
  let dstorageWorkers: number | null = null;
  let dstoragePriorityNormal = false;
  let pipelineBurstDetected = false;
  let vramPressureDetected = false;
  let refusedMemoryCount = 0;

  for (const line of lines) {
    if (line.includes('VICTORY_SUBMIT_SPLIT=1') || line.includes('(VICTORY_SUBMIT_SPLIT)')) {
      submitSplitActive = true;
    } else if (line.includes('VICTORY_SUBMIT_SPLIT=0')) {
      submitSplitActive = false;
    }

    if (line.includes('VICTORY_ASK_FIRST=1')) {
      askFirstActive = true;
    } else if (line.includes('VICTORY_ASK_FIRST=0')) {
      askFirstActive = false;
    }

    if (line.includes('dstorage: workers')) {
      const w = parseFirstNumber(line, /workers[=:]\s*(\d+)/i);
      if (w !== null) dstorageWorkers = w;
      const p = parseFirstNumber(line, /priority[=:]\s*(-?\d+)/i);
      if (p !== null && p >= 0) dstoragePriorityNormal = true;
    }

    if (/pipeline.*compil|shader.*translat|cache miss/i.test(line)) {
      pipelineBurstDetected = true;
    }

    if (/out of vram|near budget|Failed to allocate|no room|refused/i.test(line)) {
      vramPressureDetected = true;
      refusedMemoryCount += 1;
    }

    if (/frame_times|median[=:\s]/i.test(line)) {
      const med = parseFirstNumber(line, /median[=:\s]+(\d+(?:\.\d+)?)/i);
      const p95 = parseFirstNumber(line, /p95[=:\s]+(\d+(?:\.\d+)?)/i);
      const p99 = parseFirstNumber(line, /p99[=:\s]+(\d+(?:\.\d+)?)/i);
      const lng = parseFirstNumber(line, /(?:longest|max)[=:\s]+(\d+(?:\.\d+)?)/i);
      const o50 = parseFirstNumber(line, /(?:over50|>50ms?)[=:\s]+(\d+)/i);
      const o100 = parseFirstNumber(line, /(?:over100|>100ms?)[=:\s]+(\d+)/i);

      if (med !== null || p95 !== null || lng !== null) {
        frameLines += 1;
        if (med !== null) medians.push(med);
        if (p95 !== null) p95s.push(p95);
        if (p99 !== null) p99s.push(p99);
        if (lng !== null) longestMs = longestMs === null ? lng : Math.max(longestMs, lng);
        if (o50 !== null) over50Count += Math.round(o50);
        if (o100 !== null) over100Count += Math.round(o100);
      }
    }
  }

  const avg = (arr: number[]) =>
    arr.length > 0 ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10 : null;

  const medianMs = avg(medians);
  const p95Ms = avg(p95s);
  const p99Ms = avg(p99s);

  const findings: LogDiagnosis[] = [];
  const recommendedSwitches: Record<string, string> = {};

  if (submitSplitActive !== true) {
    findings.push({
      severity: 'critical',
      title: 'Gönderim Bölme Hattı (VICTORY_SUBMIT_SPLIT) Etkin Görünmüyor',
      detail:
        'Hazırlama ve D3D12 gönderim aşamaları aynı tek iş parçacığında sırayla koştuğunda kare başına 5–8 ms ek seri darboğaz oluşur.',
      action: 'VICTORY_SUBMIT_SPLIT=1, VICTORY_ASK_FIRST=1 ve VICTORY_OFF_LINE=1 anahtarlarını etkinleştirin.',
    });
    recommendedSwitches.VICTORY_SUBMIT_SPLIT = '1';
    recommendedSwitches.VICTORY_ASK_FIRST = '1';
    recommendedSwitches.VICTORY_OFF_LINE = '1';
  }

  if (medianMs !== null && medianMs > 34.5) {
    findings.push({
      severity: 'critical',
      title: `Sürekli CPU Gönderim Duvarı Tespit Edildi (Medyan ${medianMs} ms)`,
      detail:
        'Oyun 33.3 ms (30 FPS) sabit adım bütçesini aşıyor. Bu tabloda birincil neden yenileme havuzu çekişmesi, koruma değişimleri ve kopya yüküdür.',
      action: 'VICTORY_STORE_BESIDE=1, VICTORY_GUARD_HOT=75, VICTORY_FAULT_UNLOCKED=1 ve VICTORY_PASSES_HOT=1 kullanın.',
    });
    recommendedSwitches.VICTORY_STORE_BESIDE = '1';
    recommendedSwitches.VICTORY_GUARD_HOT = '75';
    recommendedSwitches.VICTORY_FAULT_UNLOCKED = '1';
    recommendedSwitches.VICTORY_PASSES_HOT = '1';
  }

  if (dstorageWorkers !== null && (dstorageWorkers > 8 || dstoragePriorityNormal)) {
    findings.push({
      severity: 'warning',
      title: `DirectStorage İşçi Aşırı Aboneliği (${dstorageWorkers} işçi)`,
      detail:
        'Çok sayıda varlık açma işçisi sahne akışı sırasında ana gönderim ve oyun iş parçacıklarıyla P-çekirdekleri için yarışarak 4–11 ms zamanlayıcı gecikmesi üretir.',
      action: 'VICTORY_DSTORAGE_WORKERS=6 ve VICTORY_DSTORAGE_PRIORITY=-1 ile sınırlandırın.',
    });
    recommendedSwitches.VICTORY_DSTORAGE_WORKERS = '6';
    recommendedSwitches.VICTORY_DSTORAGE_PRIORITY = '-1';
  }

  if (over100Count > 0 || (longestMs !== null && longestMs > 120)) {
    findings.push({
      severity: 'warning',
      title: `Ani Takılma Zirveleri Tespit Edildi (En uzun ${longestMs ?? '>100'} ms)`,
      detail:
        '100 ms üzeri kareler genellikle ilk sahne pipeline derlemesi, emekli nesne temizliği veya sahne geçişinde sayfa eşleme kilitlenmesinden kaynaklanır.',
      action: 'Oyundan önce `victory shaders` + `victory warm` çalıştırın ve VICTORY_BURY_ASIDE=1, VICTORY_SOFT_VIEWS=copies ayarlı olsun.',
    });
    recommendedSwitches.VICTORY_BURY_ASIDE = '1';
    recommendedSwitches.VICTORY_SOFT_VIEWS = 'copies';
    recommendedSwitches.VICTORY_PIPELINE_BOOK = '1';
  }

  if (pipelineBurstDetected) {
    findings.push({
      severity: 'warning',
      title: 'Çalışma Anı Pipeline Derleme Dalgalanması',
      detail: 'Önbellekte bulunmayan pipeline\'lar çizim sırasında sürücü tarafından derlenerek saniyeler süren donmalara yol açıyor.',
      action: 'VICTORY_SAMPLER_ORDER=1 ve `victory warm` ön ısıtmasını aynı switch setiyle çalıştırın.',
    });
    recommendedSwitches.VICTORY_SAMPLER_ORDER = '1';
  }

  if (vramPressureDetected) {
    findings.push({
      severity: 'critical',
      title: 'VRAM / Yükleme Tamponu Bellek Baskısı',
      detail: 'Ekran kartı bütçe sınırına dayandığında doku tahliyesi ve yeniden yükleme CPU gönderim iş parçacığını ek olarak kilitler.',
      action: '12 GB altı kartlarda Series S profiline geçin, VICTORY_ROOM_REAL=1 ve 52 GB+ sayfa dosyası kullanın.',
    });
    recommendedSwitches.VICTORY_ROOM_REAL = '1';
    recommendedSwitches.VICTORY_TEXSPK_PASS_MS = '8';
  }

  if (findings.length === 0) {
    findings.push({
      severity: 'nominal',
      title: 'Log İçinde Belirgin Bir CPU Zirvesi Bulunamadı',
      detail:
        'Ayrıştırılan satırlar normal bütçe içinde görünüyor veya standart `victory_gpu::frame_times` metrik satırlarını içermiyor.',
      action: 'Ayrıntılı tanı için `%LOCALAPPDATA%\\victory\\logs` içindeki en yeni foxhound logundan `frame_times` satırlarını yapıştırın.',
    });
  }

  return {
    lineCount: lines.length,
    frameLines,
    medianMs,
    p95Ms,
    p99Ms,
    longestMs,
    over50Count,
    over100Count,
    submitSplitActive,
    askFirstActive,
    dstorageWorkers,
    pipelineBurstDetected,
    vramPressureDetected,
    refusedMemoryCount,
    findings,
    recommendedSwitches,
  };
}
