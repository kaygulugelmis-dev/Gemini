export type DlssMode = 'off' | 'dlaa' | 'quality' | 'balanced' | 'performance';
export type FrameGenMode = 'off' | '2' | '3' | '4';

export interface HardwareProfile {
  logicalThreads: number;
  hybridCores: boolean;
  avx512: boolean;
  ramGb: 16 | 32 | 64;
  vramGb: 8 | 12 | 16 | 24;
  targetFps: 30 | 40 | 60;
  gpuVendor: 'nvidia' | 'amd';
  dlssMode: DlssMode;
  frameGen: FrameGenMode;
  zeroCopyOffload: boolean;
  prioritizeStability: boolean;
}

export interface HardwarePreset {
  id: string;
  label: string;
  subtitle: string;
  profile: HardwareProfile;
}

export const HARDWARE_PRESETS: HardwarePreset[] = [
  {
    id: 'rtx5080-r7-7700',
    label: 'RTX 5080 + R7 7700 + 32 GB',
    subtitle: 'Zen 4 AVX-512 · Sıfır-Kopya GPU · 16 GB GDDR7 · MFG 3x',
    profile: {
      logicalThreads: 16,
      hybridCores: false,
      avx512: true,
      ramGb: 32,
      vramGb: 16,
      targetFps: 30,
      gpuVendor: 'nvidia',
      dlssMode: 'quality',
      frameGen: '3',
      zeroCopyOffload: true,
      prioritizeStability: true,
    },
  },
  {
    id: 'rtx4070s-7800x3d',
    label: 'RTX 4070S + 7800X3D + 32 GB',
    subtitle: 'Referans profil · 8C/16T 3D V-Cache · 12 GB',
    profile: {
      logicalThreads: 16,
      hybridCores: false,
      avx512: true,
      ramGb: 32,
      vramGb: 12,
      targetFps: 30,
      gpuVendor: 'nvidia',
      dlssMode: 'balanced',
      frameGen: '2',
      zeroCopyOffload: false,
      prioritizeStability: true,
    },
  },
  {
    id: 'intel-hybrid-12gb',
    label: 'i7-14700K + RTX 4070 Ti + 32 GB',
    subtitle: 'Hibrit P+E çekirdek · 28T · 12 GB',
    profile: {
      logicalThreads: 28,
      hybridCores: true,
      avx512: false,
      ramGb: 32,
      vramGb: 12,
      targetFps: 30,
      gpuVendor: 'nvidia',
      dlssMode: 'balanced',
      frameGen: '2',
      zeroCopyOffload: false,
      prioritizeStability: true,
    },
  },
];

export interface SwitchEntry {
  key: string;
  value: string;
  reason: string;
  group: 'submission' | 'memory' | 'threading' | 'descriptors' | 'gpu';
}

export interface TunedConfig {
  consoleProfile: 'series-x' | 'series-s';
  wideThreads: number;
  dstorageWorkers: number;
  switches: SwitchEntry[];
  powershellCommand: string;
  buildCommand: string;
  envBlock: string;
  warnings: string[];
}

export function computeTunedConfig(profile: HardwareProfile): TunedConfig {
  const {
    logicalThreads,
    hybridCores,
    avx512,
    ramGb,
    vramGb,
    targetFps,
    gpuVendor,
    dlssMode,
    frameGen,
    zeroCopyOffload,
    prioritizeStability,
  } = profile;

  const consoleProfile: 'series-x' | 'series-s' = vramGb < 12 || ramGb < 32 ? 'series-s' : 'series-x';

  // Wide refresh threads: keep physical-core headroom for Host::submit and game threads
  const wideThreads = Math.max(2, Math.min(8, Math.round((logicalThreads * 3) / 8)));

  // DStorage decompression workers: avoid SMT contention on 8C/16T uniform CPUs (e.g., Ryzen 7 7700 -> 4)
  const dstorageWorkers = !hybridCores && logicalThreads <= 16
    ? Math.max(2, Math.min(4, Math.floor(logicalThreads / 4)))
    : Math.max(2, Math.min(6, Math.floor(logicalThreads / 3)));

  // Hot guard window: longer on 32 MB L3 / <=16T rigs to cut VirtualProtect syscalls
  const guardHotMs = logicalThreads <= 12 ? '100' : '75';

  // Passes hot: keep helper wakeup fast without burning cores on low-thread CPUs
  const passesHotUs = logicalThreads >= 16 ? '50' : '1';

  // Card awake keeps GPU clocks locked when CPU-bound on high-headroom NVIDIA GPUs (like RTX 5080)
  const cardAwake = logicalThreads >= 16 && gpuVendor === 'nvidia' ? '1' : '0';

  // Safe VRAM budget leaves ~2 GB headroom for Windows DWM + Streamline + FrameGen buffers
  const vramBudgetMb = Math.max(6144, (vramGb - 2) * 1024);

  const switches: SwitchEntry[] = [
    {
      key: 'VICTORY_SUBMIT_SPLIT',
      value: '1',
      reason: 'Bir sonraki gönderimi hazırlarken mevcut gönderimi ayrı iş parçacığından (victory-send) iletir.',
      group: 'submission',
    },
    {
      key: 'VICTORY_ASK_FIRST',
      value: '1',
      reason: 'GetWriteWatch sorgusunu gönderimin başında paralel iş parçacığında başlatır.',
      group: 'submission',
    },
    {
      key: 'VICTORY_OFF_LINE',
      value: '1',
      reason: 'Kart adımlarının tanımlayıcı yuva yazımlarını ana hazırlama hattından çıkarır.',
      group: 'submission',
    },
    {
      key: 'VICTORY_THIN',
      value: '1',
      reason: 'Oyun komut listesi çağrılarını hafif kelime akışına yazar, çeviriyi arka planda paralel yapar.',
      group: 'submission',
    },
    {
      key: 'VICTORY_JOIN_PARTS',
      value: '16',
      reason: 'Küçük gönderimleri tek D3D12 paketinde birleştirerek sürücü çağrı yükünü düşürür.',
      group: 'submission',
    },
    {
      key: 'VICTORY_CLOSED_PLAN',
      value: '1',
      reason: 'Komut listesi kapatılırken yenileme özetlerini (ListFront) kayıt iş parçacıklarında önceden katlar.',
      group: 'submission',
    },
    {
      key: 'VICTORY_JOIN_BARRIERS',
      value: '1',
      reason: 'Ardışık D3D12 ResourceBarrier çağrılarını (doku geçişi + aliasing) tek sürücü çağrısında birleştirir.',
      group: 'submission',
    },
    {
      key: 'VICTORY_LIST_IDLE_MOST',
      value: ramGb >= 32 ? '1024' : '512',
      reason: 'Boşta bekleyen komut ayırıcı havuzunu büyüterek kare içinde yeniden oluşturma takılmalarını keser.',
      group: 'submission',
    },
    {
      key: 'VICTORY_RELAY',
      value: '2',
      reason: 'Shader yazımlarını kopya kuyruğunda arka planda indirir, CPU beklemesini kaldırır.',
      group: 'submission',
    },
    {
      key: 'VICTORY_RELAY_COPY',
      value: '1',
      reason: 'Geri okumaları doğrudan çizim kuyruğu yerine GPU kopya kuyruğuna taşır.',
      group: 'submission',
    },
    {
      key: 'VICTORY_WIDE_THREADS',
      value: String(wideThreads),
      reason: `${logicalThreads} mantıksal iş parçacığı için oyun ve gönderim iş parçacıklarını boğmayan optimal yenileme havuzu.`,
      group: 'threading',
    },
    {
      key: 'VICTORY_PASSES_HOT',
      value: passesHotUs,
      reason:
        logicalThreads >= 16
          ? 'Yardımcı iş parçacıklarını gönderim başlangıcında kısa süre uyanık tutarak uyandırma gecikmesini keser.'
          : 'Çekirdek kıtlığı yaratmadan yalnızca gönderim başında yardımcıları erken uyandırır.',
      group: 'threading',
    },
    {
      key: 'VICTORY_DSTORAGE_WORKERS',
      value: String(dstorageWorkers),
      reason:
        !hybridCores && logicalThreads === 16
          ? 'Tek CCD 8C/16T işlemcide (Ryzen 7 7700) SMT ve 32 MB L3 çekişmesini önlemek için 4 işçi ile sınırlar.'
          : 'Sahne akışında zlib/BCPack açma işçilerinin tüm çekirdekleri kilitlemesini engeller.',
      group: 'threading',
    },
    {
      key: 'VICTORY_DSTORAGE_PRIORITY',
      value: '-1',
      reason: 'Varlık açma iş parçacıklarını normalin altında öncelikle çalıştırır.',
      group: 'threading',
    },
    {
      key: 'VICTORY_HELPER_PRIORITY',
      value: '1',
      reason: 'Karenin beklediği Victory gönderim ve yenileme iş parçacıklarına öncelik verir.',
      group: 'threading',
    },
    {
      key: 'VICTORY_FAST_CORES',
      value: hybridCores ? '2' : '0',
      reason: hybridCores
        ? 'Hibrit P+E çekirdekli işlemcide kritik gönderim/yenileme hattını P-çekirdeklerinde tutar.'
        : 'Tek tip çekirdekli işlemcide (AMD Ryzen tek CCD) gereksiz CPU set sorgusunu atlar.',
      group: 'threading',
    },
    {
      key: 'VICTORY_STORE_BESIDE',
      value: '1',
      reason: 'Korunan belleğe tekil yazımları VirtualProtect çağırmadan yan görünümden uygular.',
      group: 'memory',
    },
    {
      key: 'VICTORY_GUARD_HOT',
      value: guardHotMs,
      reason: `Tekrar yazılan sıcak blokları ${guardHotMs} ms açık bırakarak sayfa koruma çağrılarını düşürür.`,
      group: 'memory',
    },
    {
      key: 'VICTORY_FAULT_UNLOCKED',
      value: '1',
      reason: 'Yazma hatası işleyicisinin global koruma kilidinde beklemesini engeller.',
      group: 'memory',
    },
    {
      key: 'VICTORY_SOFT_VIEWS',
      value: 'copies',
      reason: 'Sahne geçişlerinde Windows sanal görünüm yeniden eşleme donmalarını önler.',
      group: 'memory',
    },
    {
      key: 'VICTORY_WC_NO_BACK',
      value: '1',
      reason: 'Büyük write-combined tamponlardaki shader yazımlarının gereksiz CPU geri kopyasını keser.',
      group: 'memory',
    },
    {
      key: 'VICTORY_SEND_WB',
      value: '0',
      reason: 'Yükleme tamponlarını write-combined tutarak 32 MB L3 önbelleğin büyük kopyalarla boşaltılmasını engeller.',
      group: 'memory',
    },
    {
      key: 'VICTORY_HOLES_ONCE',
      value: '30',
      reason: 'Ayrılmamış bellek boşluklarının VirtualQuery sonuçlarını 30 kare önbellekte tutarak binlerce çekirdek çağrısını atlar.',
      group: 'memory',
    },
    {
      key: 'VICTORY_SCRATCH_SPARE_MB',
      value: ramGb >= 32 ? '128' : '64',
      reason: '32 GB bellek baskısında yedek scratch tamponlarını sıfırlamak yerine sıcak tutarak her karede CreateCommittedResource takılmasını önler.',
      group: 'memory',
    },
    {
      key: 'VICTORY_HEAP_SYNC_FIRST',
      value: '1',
      reason: 'Tanımlayıcı yığını senkronizasyonunu kart adımı planlamasıyla paralel başlatır.',
      group: 'descriptors',
    },
    {
      key: 'VICTORY_SPANS_QUICK',
      value: '1',
      reason: 'Yerleştirilmemiş doku dışındaki yuva yazımlarında kilit almadan hızlı geçiş yapar.',
      group: 'descriptors',
    },
    {
      key: 'VICTORY_HEAP_SYNC_AT_SUBMIT',
      value: '1',
      reason: 'Yığın aynalamasını çizim başına değil gönderim sınırında birleştirir.',
      group: 'descriptors',
    },
    {
      key: 'VICTORY_TEXSPK_PASS_MS',
      value: prioritizeStability ? '6' : '8',
      reason: 'Kare başına indeksli doku tarama süresini sınırlandırarak ani kare sıçramalarını keser.',
      group: 'descriptors',
    },
    {
      key: 'VICTORY_VRAM_BUDGET_MB',
      value: String(vramBudgetMb),
      reason: `${vramGb} GB VRAM için Windows/Streamline payı bırakarak gereksiz doku tahliyesini (CPU yükünü) engeller.`,
      group: 'gpu',
    },
    {
      key: 'VICTORY_LEVELS_ON_DEMAND',
      value: vramGb >= 12 ? '0' : '1',
      reason:
        vramGb >= 12
          ? '12 GB+ VRAM ile tüm doku detay seviyelerini önceden tutarak akış anındaki CPU/IO yükünü azaltır.'
          : 'Düşük VRAM\'de taşmayı önlemek için mip seviyelerini talep üzerine yükler.',
      group: 'gpu',
    },
    {
      key: 'VICTORY_CARD_AWAKE',
      value: cardAwake,
      reason:
        cardAwake === '1'
          ? 'CPU sınırlı sahnelerde RTX kartın boşta kalıp saat hızı düşürmesini (clock droop) engeller.'
          : 'CPU çekirdekleri sınırlı olduğundan arka planda ek D3D12 compute gönderim yükünü kapatır.',
      group: 'gpu',
    },
  ];

  if (gpuVendor === 'nvidia' && dlssMode !== 'off') {
    switches.push({
      key: 'VICTORY_DLSS_PRESET',
      value: 'k',
      reason: 'DLSS 4 Transformer modeli (Preset K) — RTX 50/40 kartlarda ek CPU yükü olmadan daha net görüntü.',
      group: 'gpu',
    });
  }

  if (gpuVendor === 'nvidia' && frameGen !== 'off') {
    switches.push({
      key: 'VICTORY_FRAMEGEN',
      value: '1',
      reason: 'CPU 30 FPS sınırındayken Reflex ile ara kare üreterek akıcılığı 2x–4x artırır.',
      group: 'gpu',
    });
    if (frameGen === '3' || frameGen === '4') {
      switches.push({
        key: 'VICTORY_FRAMEGEN_FRAMES',
        value: frameGen,
        reason: `RTX 50 Blackwell Multi Frame Generation (${frameGen}x) — 30 işlenen kareden ${Number(frameGen) * 30} FPS görüntü.`,
        group: 'gpu',
      });
    }
  }

  if (zeroCopyOffload) {
    switches.push(
      {
        key: 'VICTORY_PORT_CONSTANTS',
        value: '1',
        reason: '174 MB sabitler yığınını OpenExistingHeapFromAddress1 ile GPU\'ya doğrudan açar (~4.600 sabit kopyasını ve 17 MB/kare kirli takibini kaldırır, sıfır görsel bozulma).',
        group: 'memory',
      },
      {
        key: 'VICTORY_INPLACE',
        value: '1',
        reason: 'Özel ayrılmış tampon-dışı bellek pencerelerini güvenli Aşama 1 yerinde okumaya geçirir (Batch kısa-devresi ile Arc/HashMap ve shadow kopyasını atlar).',
        group: 'memory',
      }
    );
  }

  if (ramGb <= 32 || gpuVendor === 'amd') {
    switches.push({
      key: 'VICTORY_RESIDENCY_LIMITED',
      value: '1',
      reason: '32 GB RAM ile sistemin ~48 GB commit sınırında sayfa dosyasına taşarak takılmasını önler.',
      group: 'memory',
    });
  }

  const moreEntries = switches
    .filter(
      (s) =>
        s.key !== 'VICTORY_FRAMEGEN' &&
        s.key !== 'VICTORY_FRAMEGEN_FRAMES' &&
        s.key !== 'VICTORY_PORT_CONSTANTS' &&
        s.key !== 'VICTORY_INPLACE'
    )
    .map((s) => `${s.key}='${s.value}'`)
    .join('; ');
  const seriesFlag = consoleProfile === 'series-s' ? ' -SeriesS' : '';
  const fpsFlag = targetFps !== 30 ? ` -Fps ${targetFps}` : '';
  const dlssFlag = gpuVendor === 'nvidia' ? ` -Dlss ${dlssMode}` : ' -Dlss off';
  const zeroCopyFlag = zeroCopyOffload ? ' -ZeroCopy' : '';
  const fgFlag =
    gpuVendor === 'nvidia' && frameGen !== 'off'
      ? frameGen === '2'
        ? ' -FrameGen'
        : ` -FrameGen -FrameGenFrames ${frameGen}`
      : '';

  const powershellCommand = `.\\scripts\\play-foxhound.ps1 -Exe 'D:\\Games\\MyDump\\game_scarlett_master.exe'${seriesFlag}${dlssFlag}${fgFlag}${zeroCopyFlag}${fpsFlag} -More @{ ${moreEntries} }`;

  const buildCommand = avx512
    ? `.\\scripts\\build-launcher.ps1 -Package -Cpu znver4`
    : `.\\scripts\\build-launcher.ps1 -Package -Cpu native`;

  const envBlock = switches.map((s) => `$env:${s.key} = "${s.value}"`).join('\n');

  const warnings: string[] = [];
  if (zeroCopyOffload && vramGb < 12) {
    warnings.push(
      'Sıfır-Kopya GPU Yük Aktarımı (VICTORY_PORT_CONSTANTS=1 + VICTORY_INPLACE=1) PCIe 4.0/5.0 bant genişliği ve yüksek sistem/ekran kartı bellek payı gerektirir; 8 GB VRAM kartlarda kapatılması önerilir.'
    );
  }
  if (ramGb === 32) {
    warnings.push(
      '32 GB RAM ile oyun + uyumluluk katmanı ~48 GB sanal bellek (commit) kullanır. Windows sayfa dosyasının (page file) NVMe SSD üzerinde sistem yönetiminde açık ve en az 30 GB boş alana sahip olduğundan emin olun.'
    );
  }
  if (ramGb < 32) {
    warnings.push(
      '16 GB RAM ile Series X profili yoğun sayfa dosyası (swap) oluşturur; Series S profili ve en az 40 GB sistem yönetiminde page file önerilir.'
    );
  }
  if (vramGb < 12) {
    warnings.push(
      '8 GB VRAM ile doku tahliyesi CPU gönderim iş parçacığını ek olarak zorlar; Series S profili ve VICTORY_ROOM_REAL=1 kritik önem taşır.'
    );
  }
  if (gpuVendor === 'nvidia' && (frameGen === '3' || frameGen === '4')) {
    warnings.push(
      'DLSS Multi Frame Generation (3x/4x) yalnızca RTX 50 serisi kartlarda, Windows Donanım Hızlandırmalı GPU Zamanlaması (HAGS) açıkken ve tam ekranda etkinleşir.'
    );
  }
  if (targetFps === 60) {
    warnings.push(
      '60 FPS (16.6 ms) ham işleme hedefi tek gönderim iş parçacığını zorlar; 30 FPS temel hız + RTX 50 Multi Frame Generation (3x/4x) çok daha kararlı kare süresi verir.'
    );
  }

  return {
    consoleProfile,
    wideThreads,
    dstorageWorkers,
    switches,
    powershellCommand,
    buildCommand,
    envBlock,
    warnings,
  };
}
