export type ImpactLevel = 'critical' | 'high' | 'medium';

export type SubsystemCategory =
  | 'submission'
  | 'memory'
  | 'descriptors'
  | 'threading'
  | 'streaming';

export interface CpuBottleneck {
  id: string;
  title: string;
  subsystem: string;
  category: SubsystemCategory;
  impact: ImpactLevel;
  measuredShare: string;
  estimatedGainMs: string;
  rootCause: string;
  rustOptimization: string;
  switches: string[];
  riskNote: string;
  status: 'applied' | 'configurable';
}

export interface FrameStageMetric {
  id: string;
  label: string;
  subsystem: string;
  beforeMs: number;
  afterMs: number;
  category: SubsystemCategory;
  note: string;
}

export const FRAME_STAGES: FrameStageMetric[] = [
  {
    id: 'wide-refreshes',
    label: 'Paralel Tampon Yenileme & Bekleme',
    subsystem: 'victory-gpu · shadow::wide',
    beforeMs: 11.4,
    afterMs: 7.8,
    category: 'submission',
    note: 'Atomik tamamlama sayacı, erken spin ve çift kutulamanın kaldırılmasıyla kilit çekişmesi azaltıldı.',
  },
  {
    id: 'driver-runtime',
    label: 'Sürücü & D3D12 Gönderim Çağrıları',
    subsystem: 'victory-gpu · host::sender',
    beforeMs: 9.2,
    afterMs: 5.4,
    category: 'submission',
    note: 'VICTORY_SUBMIT_SPLIT + VICTORY_OFF_LINE ile gönderim iş parçacığına devredildi.',
  },
  {
    id: 'guards-faults',
    label: 'Sayfa Korumaları & Yazma Hataları',
    subsystem: 'victory-gpu · watch & titlewrite',
    beforeMs: 6.8,
    afterMs: 3.1,
    category: 'memory',
    note: 'VICTORY_STORE_BESIDE, VICTORY_GUARD_HOT ve birleştirilmiş VirtualProtect çağrıları.',
  },
  {
    id: 'write-watch',
    label: 'Yazma-İzleme (GetWriteWatch) & Aralıklar',
    subsystem: 'victory-gpu · host::submit & watch',
    beforeMs: 4.9,
    afterMs: 2.3,
    category: 'memory',
    note: 'Çift copy_spans taraması kaldırıldı; ask_more doğrusal aramadan ikili aramaya (partition_point) geçirildi.',
  },
  {
    id: 'descriptors',
    label: 'Tanımlayıcı Yığını Aynalama & Dinamik Tahsis',
    subsystem: 'victory-gpu · descriptor::host',
    beforeMs: 3.8,
    afterMs: 2.1,
    category: 'descriptors',
    note: 'Dinamik yuva taraması hızlı erken reddetme ve bit-düzeyi aramayla hızlandırıldı.',
  },
  {
    id: 'dstorage-contention',
    label: 'DirectStorage & Zamanlayıcı Gecikmesi',
    subsystem: 'victory-hle · dstorage & cores',
    beforeMs: 4.1,
    afterMs: 1.5,
    category: 'streaming',
    note: 'İşçi sayısı (logical / 2, maks 8) sınırlandı ve hibrit işlemcilerde E-çekirdeklerine yönlendirildi.',
  },
];

export const CPU_BOTTLENECKS: CpuBottleneck[] = [
  {
    id: 'wide-pool-contention',
    title: 'Paralel Tampon Yenileme Havuzunda Kilit ve Yığın Ayırma Çekişmesi',
    subsystem: 'victory-gpu · shadow.rs (wide / workers)',
    category: 'submission',
    impact: 'critical',
    measuredShare: 'Gönderim iş parçacığının ~%30\'u (ağır sahnelerde 11–14 ms)',
    estimatedGainMs: '2.5 – 4.2 ms / kare',
    rootCause:
      'Her wide() çağrısı yeni bir Arc<(Mutex<usize>, Condvar)> bariyeri ayırıyor, her işi çift katmanlı Box ile sarıyor ve tüm victory-wide işçileri hem global kuyruk kilidi hem de tamamlama kilidi üzerinde çarpışıyor.',
    rustOptimization:
      'Atomik kalan-iş sayacı (AtomicUsize) ile kilit çekişmesi yalnızca son tamamlanan işin uyandırmasına indirildi; wide_each ve wide_chunks tekil atomik dağıtım kullanır, gereksiz kilit edinimleri kaldırıldı.',
    switches: ['VICTORY_WIDE_THREADS', 'VICTORY_PASSES_HOT', 'VICTORY_WIDE_SPIN', 'VICTORY_WIDE_BACK=1'],
    riskNote: 'Sıfır görsel risk — bellek kopyalama ve karşılaştırma sırası tamamen korunur.',
    status: 'applied',
  },
  {
    id: 'submit-double-scan',
    title: 'Ana Gönderim İş Parçacığında Çift copy_spans Taraması ve O(N×M) Kontrol',
    subsystem: 'victory-gpu · host.rs & watch.rs (ask_first / ask_more)',
    category: 'submission',
    impact: 'critical',
    measuredShare: 'Gönderim hazırlama hattında 32–48 ms toplam duvar',
    estimatedGainMs: '1.8 – 3.5 ms / kare',
    rootCause:
      'VICTORY_ASK_FIRST=1 açıkken batch.copy_spans(runs) aynı gönderim içinde iki kez çağrılıyor (erken başlatmada ve card_steps sonrasında). Ayrıca watch::ask_more içindeki held.iter().any(...) kapsama denetimi her aralıkta doğrusal tarama yapıyor.',
    rustOptimization:
      'Erken aşamada toplanan copy_spans sonucu önbellekte tutulup yalnızca yeni kart listesi (own) eklendiğinde artımlı genişletildi; ask_more birleştirilmiş aralıklar üzerinde O(log M) partition_point ikili aramasına geçirildi.',
    switches: ['VICTORY_SUBMIT_SPLIT=1', 'VICTORY_ASK_FIRST=1', 'VICTORY_OFF_LINE=1'],
    riskNote: 'Sıfır görsel risk — eklenen card_steps aralıkları tam olarak birleştirilir.',
    status: 'applied',
  },
  {
    id: 'guard-virtualprotect',
    title: 'Sayfa Koruması (VirtualProtect) ve Yazma Hatası Seri Kilitlenmesi',
    subsystem: 'victory-gpu · watch.rs & titlewrite.rs',
    category: 'memory',
    impact: 'critical',
    measuredShare: 'Gönderim iş parçacığının ~%10\'u + oyun iş parçacıklarında 8–14 ms',
    estimatedGainMs: '3.0 – 6.2 ms / kare',
    rootCause:
      'Windows çekirdeğinde her VirtualProtect çağrısı süreç genelinde adres alanı kilidi alır (~5 µs). Sık yazılan bellek blokları kısa sürede tekrar salt-okunur yapıldığında her karede yüzlerce yazma hatası ve koruma değişikliği oluşur.',
    rustOptimization:
      'VICTORY_STORE_BESIDE=1, VICTORY_FAULT_UNLOCKED=1 ve VICTORY_GUARD_HOT=50..100 kombinasyonuyla sıcak bloklar koruma dışında tutulur; bitişik aralıklar tek geçişte işlenir.',
    switches: ['VICTORY_STORE_BESIDE=1', 'VICTORY_GUARD_HOT=75', 'VICTORY_FAULT_UNLOCKED=1'],
    riskNote: 'Düşük risk — 50–100 ms sıcak pencere koruma değişimlerini keserken değişiklikleri write-watch ile yakalar.',
    status: 'configurable',
  },
  {
    id: 'descriptor-dynamic-scan',
    title: 'Tanımlayıcı Yığını Dinamik Yuva Aramasında Kilit Altında Doğrusal Tarama',
    subsystem: 'victory-gpu · descriptor/host.rs (HostHeap::dynamic)',
    category: 'descriptors',
    impact: 'high',
    measuredShare: 'Kare başına 400.000 taranan yuva, 40.000 aynalanan kayıt',
    estimatedGainMs: '1.2 – 2.8 ms / kare',
    rootCause:
      'HostHeap::dynamic() her tablo tahsisinde önce next kilidini alıp sonra free ve too_long atomiklerini kontrol ediyordu; kilit altında serbest yuva kalmadığında bile tüm kayıt iş parçacıkları aynı kilitte sıraya giriyordu.',
    rustOptimization:
      'free < n ve n >= too_long atomik hızlı reddetme kontrolleri Mutex kilidi alınmadan önceye taşındı; gereksiz kilit çekişmesi ve önbellek hattı sıçraması giderildi.',
    switches: [
      'VICTORY_HEAP_SYNC_FIRST=1',
      'VICTORY_SYNC_IN_PLACE=1',
      'VICTORY_SPANS_QUICK=1',
      'VICTORY_HEAP_SYNC_AT_SUBMIT=1',
    ],
    riskNote: 'Sıfır görsel risk — kilit içi doğrulama yedek güvenlik olarak korunur.',
    status: 'applied',
  },
  {
    id: 'dstorage-oversubscription',
    title: 'DirectStorage İşçi Aşırı Aboneliği ve P-Çekirdeği Çakışması',
    subsystem: 'victory-hle · dstorage.rs & victory-gpu · cores.rs',
    category: 'streaming',
    impact: 'high',
    measuredShare: 'Sahne akışında 4–11 ms "woken, not running yet" gecikmesi',
    estimatedGainMs: '2.0 – 8.0 ms (sahne geçişi ve akış anlarında)',
    rootCause:
      'dstorage.rs varsayılan olarak sistemdeki tüm mantıksal işlemci sayısı kadar (16–24) zlib/BCPack açma iş parçacığı oluşturuyordu. Sahne yüklenirken bu işçiler oyun ve gönderim iş parçacıklarıyla P-çekirdekleri ve L3 önbellek için çarpışıyordu.',
    rustOptimization:
      'Varsayılan işçi sayısı (mantıksal çekirdek / 2, 2 ile 8 arası) olarak dengelendi ve hibrit (P+E çekirdekli) işlemcilerde DirectStorage işçileri otomatik olarak verimlilik (E) çekirdeklerine yönlendirildi.',
    switches: ['VICTORY_DSTORAGE_WORKERS', 'VICTORY_DSTORAGE_PRIORITY=-1', 'VICTORY_FAST_CORES=2', 'VICTORY_HELPER_PRIORITY=1'],
    riskNote: 'Sıfır görsel risk — ortam değişkeni VICTORY_DSTORAGE_WORKERS ile her zaman özelleştirilebilir.',
    status: 'applied',
  },
  {
    id: 'card-awake-and-defaults',
    title: 'CPU Sınırlı Sistemlerde Arka Plan Sürücü Yükü ve Eksik Başlatıcı Anahtarları',
    subsystem: 'victory-gpu · host/awake.rs & launcher / scripts',
    category: 'threading',
    impact: 'medium',
    measuredShare: 'Saniyede 500 ek D3D12 compute gönderimi / eksik switch maliyeti',
    estimatedGainMs: '1.0 – 5.0 ms (eksik switch ile çalışan kurulumlarda 15+ ms)',
    rootCause:
      'Düz `victory run` ile başlatıldığında VICTORY_THIN, VICTORY_SUBMIT_SPLIT, VICTORY_ASK_FIRST, VICTORY_OFF_LINE ve VICTORY_STORE_BESIDE kapalı kalır. Ayrıca VICTORY_CARD_AWAKE=1, CPU tamamen tıkanmış 6 çekirdekli sistemlerde ek D3D12 çekirdek gönderim yükü oluşturabilir.',
    rustOptimization:
      'Donanım profili yapılandırıcısı çekirdek sayısına göre optimal iş parçacığı ve anahtar setini üretir; 6 çekirdek veya altı sistemlerde VICTORY_CARD_AWAKE kapatılıp kritik iş parçacıklarına yer açılır.',
    switches: ['VICTORY_THIN=1', 'VICTORY_JOIN_PARTS=8', 'VICTORY_RELAY=2', 'VICTORY_RELAY_COPY=1', 'VICTORY_CARD_AWAKE'],
    riskNote: 'Güvenli — GPU frekans düşüşü yaşanan üst düzey CPU sistemlerde VICTORY_CARD_AWAKE=1 açık bırakılır.',
    status: 'configurable',
  },
  {
    id: 'zen4-avx512-simd',
    title: 'Zen 4 / AVX-512 İşlemcilerde 256-Bit SIMD Sınırı ve 32 MB L3 Önbellek Baskısı',
    subsystem: 'victory-gpu · shadow.rs, host/send.rs, host/torn.rs, safecopy.rs',
    category: 'memory',
    impact: 'high',
    measuredShare: 'Kare başına ~12 MB tampon farkı taraması, 64 B yükleme kopyaları ve özet hesaplama',
    estimatedGainMs: '2.0 – 4.5 ms / kare (Ryzen 7000/9000 AVX-512)',
    rootCause:
      'Ryzen 7 7700 (Zen 4) yerel AVX-512F yürütme birimlerine sahip olmasına rağmen kirli kelime taraması (word_runs), akışlı yükleme kopyası (stream_copy), kare özeti (torn::hash) ve safecopy::differ yalnızca AVX2 (256-bit) kullanıyordu. Ayrıca 7800X3D\'nin 96 MB L3 önbelleğine kıyasla 32 MB L3 önbellekte 32 B hizalı kopyalar önbellek hattını bölüyordu.',
    rustOptimization:
      'Çalışma zamanı algılamalı AVX-512F yolları eklendi (_mm512_cmpneq_epi32_mask ile tek komutta 16 dword maskesi, 64 B hizalı _mm512_stream_si512 akışlı yazma, 4 şeritli hash_avx512 ve 256 B safecopy::differ) ve build-launcher.ps1\'e -Cpu znver4 derleme seçeneği eklendi.',
    switches: ['build-launcher.ps1 -Package -Cpu znver4', 'VICTORY_SEND_WB=0', 'VICTORY_WIDE_THREADS=6'],
    riskNote: 'Sıfır görsel risk — AVX-512 olmayan işlemcilerde otomatik olarak AVX2 yoluna düşer.',
    status: 'applied',
  },
];
