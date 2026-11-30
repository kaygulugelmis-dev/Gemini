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
    label: 'Paralel Tampon Yenileme & İş Havuzları',
    subsystem: 'victory-gpu · shadow::Workers & land::Pool',
    beforeMs: 11.4,
    afterMs: 5.9,
    category: 'submission',
    note: 'Sıfır-ayırmalı kilit-serbest kapsamlı dağıtım (try_wide_for), land::Pool atomik iş çalma ve in-place kısa-devresi uygulandı.',
  },
  {
    id: 'driver-runtime',
    label: 'Yükleme Paketleme (Scatter) & Gönderim',
    subsystem: 'victory-gpu · host::send & host::sender',
    beforeMs: 9.2,
    afterMs: 4.6,
    category: 'submission',
    note: 'AVX2 64 B scatter çift paketleme, tek geçişli kısa aralık toplama ve VICTORY_SUBMIT_SPLIT + VICTORY_OFF_LINE aktif.',
  },
  {
    id: 'guards-faults',
    label: 'Sayfa Korumaları & Sıfır-Kopya GPU Yük Aktarımı',
    subsystem: 'victory-gpu · port, inplace & watch',
    beforeMs: 6.8,
    afterMs: 2.2,
    category: 'memory',
    note: 'VICTORY_PORT_CONSTANTS=1 ve VICTORY_INPLACE=1 ile sabitler yığını ve özel pencereler doğrudan GPU\'ya aktarılır.',
  },
  {
    id: 'write-watch',
    label: 'Yazma-İzleme (GetWriteWatch) & Aralıklar',
    subsystem: 'victory-gpu · host::submit & watch',
    beforeMs: 4.9,
    afterMs: 1.9,
    category: 'memory',
    note: 'Çift copy_spans taraması kaldırıldı; ask_more ve Askings::drop ikili arama / hızlı temizleme yoluna geçirildi.',
  },
  {
    id: 'descriptors',
    label: 'Tanımlayıcı Yığını Aynalama & Dinamik Tahsis',
    subsystem: 'victory-gpu · descriptor & descriptor::host',
    beforeMs: 3.8,
    afterMs: 1.6,
    category: 'descriptors',
    note: 'sync_heaps parça Mutex dizisi kilit-serbest SyncSlots yapısına çevrildi; dinamik tahsis kilit öncesi hızlı reddetme yapar.',
  },
  {
    id: 'dstorage-contention',
    label: 'DirectStorage & Zamanlayıcı Gecikmesi',
    subsystem: 'victory-hle · dstorage & cores',
    beforeMs: 4.1,
    afterMs: 1.4,
    category: 'streaming',
    note: 'İşçi sayısı 8C/16T işlemcide 4 işçiyle sınırlandı; hibrit CPU\'larda E-çekirdeklerine yönlendirildi.',
  },
];

export const CPU_BOTTLENECKS: CpuBottleneck[] = [
  {
    id: 'wide-pool-contention',
    title: 'Kilit-Serbest Sıfır-Ayırmalı İş Havuzları (land::Pool & shadow::Workers)',
    subsystem: 'victory-gpu · land.rs, shadow.rs (try_wide_for), descriptor.rs',
    category: 'submission',
    impact: 'critical',
    measuredShare: 'Gönderim, iniş, scatter ve tanımlayıcı senkronizasyonunda ~%32 CPU yükü',
    estimatedGainMs: '3.5 – 6.0 ms / kare',
    rootCause:
      'land::Pool her tekil iş öğesi için Mutex kilidini 2 kez alıyordu; shadow::wide_each/wide_chunks/take_snapshots her çağrıda Arc + çift Box + VecDeque ayırıyor, descriptor::sync_heaps ise her sayfa parçası için ayrı Mutex oluşturuyordu.',
    rustOptimization:
      'land::Pool tamamen atomik iş çalma (AtomicUsize::fetch_add) + kısa adaptif spin yapısına çevrildi; shadow::Workers içine kilitlenmez (try_lock) sıfır-ayırmalı try_wide_for kapsamlı dağıtımı eklendi; descriptor::sync_heaps kilit-serbest ayrık SyncSlots dizisine geçirildi.',
    switches: ['VICTORY_WIDE_THREADS=6', 'VICTORY_PASSES_HOT=50', 'VICTORY_WIDE_BACK=1'],
    riskNote: 'Sıfır görsel risk — tüm iç içe çağrılar kuyruk yedek yoluna düşer, bellek sıralaması tam korunur.',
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
    title: 'Zen 4 / AVX-512 Fark Taraması ve AVX2 64 B Scatter Paketleme',
    subsystem: 'victory-gpu · shadow.rs, host/send.rs, host/torn.rs, safecopy.rs',
    category: 'memory',
    impact: 'high',
    measuredShare: 'Kare başına ~12 MB fark taraması + ~80.000 kısa kirli aralık (offset, dword) yazımı',
    estimatedGainMs: '2.5 – 5.2 ms / kare (Ryzen 7000/9000 AVX-512)',
    rootCause:
      'Ryzen 7 7700 yerel AVX-512F desteklemesine rağmen kirli kelime taraması ve akışlı kopya AVX2 ile sınırlıydı; ayrıca host/send.rs içindeki run_scatter 80.000 kısa aralığı 3 ayrı geçişte tarayıp skaler 8 baytlık yazımlarla WC belleğe yazıyordu.',
    rustOptimization:
      'AVX-512F yolları (_mm512_cmpneq_epi32_mask, 64 B _mm512_stream_si512, hash_avx512, safecopy) eklendi; send::take tek geçişte kısa aralıkları toplayıp AVX2 _mm256_unpacklo/hi_epi32 ile tam 64 B önbellek hattı boyutunda WC yazımı yapar.',
    switches: ['build-launcher.ps1 -Package -Cpu znver4', 'VICTORY_SEND_WB=0', 'VICTORY_WIDE_THREADS=6'],
    riskNote: 'Sıfır görsel risk — çalışma zamanı CPU algılaması AVX-512 olmayan işlemcilerde otomatik AVX2/skaler yola düşer.',
    status: 'applied',
  },
  {
    id: 'zero-copy-gpu-offload',
    title: 'Xbox UMA Bellek Öykünmesinde Sıfır-Kopya GPU Yük Aktarımı',
    subsystem: 'victory-gpu · port.rs, inplace.rs, host.rs (Batch in_place kısa-devresi)',
    category: 'memory',
    impact: 'critical',
    measuredShare: 'Kare başına ~4.600 sabit doldurma + ~17 MB sabit yığını ve özel pencere kopyalama',
    estimatedGainMs: '3.0 – 5.5 ms / kare (RTX 5080 / 16 GB+ PCIe 5.0)',
    rootCause:
      'Xbox paylaşımlı belleğinin PC\'de gölge tamponlarla öykünmesi, 174 MB sabitler yığını ve özel ayrılmış bellek pencerelerinin her karede CPU tarafından taranıp kopyalanmasına yol açıyordu.',
    rustOptimization:
      'Batch::extend_copy_spans, add, refresh_front ve refresh_ahead in_place() gölgelerini O(1) atlayacak şekilde güncellendi; Launcher ve play-foxhound.ps1 içine güvenli VICTORY_PORT_CONSTANTS=1 + VICTORY_INPLACE=1 seçeneği eklendi.',
    switches: ['play-foxhound.ps1 -ZeroCopy', 'VICTORY_PORT_CONSTANTS=1', 'VICTORY_INPLACE=1'],
    riskNote: 'Sıfır görsel bozulma — yalnızca güvenli Aşama 1 yerinde okuma ve sabitler yığını açılır; titreme yapan WC_BAR/PLACED_READS kapalı kalır.',
    status: 'applied',
  },
  {
    id: 'sharded-retire-and-warm-pools',
    title: '16-Parçalı Emeklilik Kuyruğu, Sıcak Scratch/Upload Havuzları & Liste Havuzu',
    subsystem: 'victory-gpu · host.rs (RETIRED/RETIRE_TLS/WARM_SPARE) & list.rs',
    category: 'memory',
    impact: 'critical',
    measuredShare: '32 GB RAM baskısında saniyede ~330 CreateCommittedResource + karede ~20.000 emeklilik kilidi',
    estimatedGainMs: '3.0 – 7.5 ms / kare (32 GB RAM sistemlerde ani takılmalarda 15+ ms)',
    rootCause:
      'Tek global RETIRED kilidi kare başına ~20.000 kaynak emekliliğinde tüm iş parçacıklarını bekletiyordu. Ayrıca 32 GB RAM baskısı tetiklendiğinde sweep() tüm scratch tamponlarını her saniye 0\'a silip sonraki karede yüzlerce yeni D3D12 kaynağı ürettiriyordu.',
    rustOptimization:
      'RETIRED 16 parçaya bölündü, iş parçacığı başına 64\'lü RETIRE_TLS toplu tamponu ve 100 ms aralıklı arka plan temizleyici eklendi; baskı altında 128 MiB sıcak scratch + 64–128 MiB upload havuzu ve 1024 boş liste havuzu korundu.',
    switches: ['VICTORY_SCRATCH_SPARE_MB=128', 'VICTORY_LIST_IDLE_MOST=1024'],
    riskNote: 'Sıfır görsel risk — kritik sanal bellek sınırında (critical_commit) havuzlar otomatik olarak sıfırlanır.',
    status: 'applied',
  },
  {
    id: 'closed-plan-barriers-holes-fused',
    title: 'Kapanışta Ön-Planlama, Bariyer Birleştirme, Boşluk Önbelleği ve Füzyonlu AVX-512',
    subsystem: 'victory-gpu · host.rs, host/rec.rs, watch.rs, shadow.rs',
    category: 'submission',
    impact: 'high',
    measuredShare: 'Gönderim taraması, 2.400+ bariyer çağrısı, binlerce VirtualQuery ve çift geçişli bellek kopyası',
    estimatedGainMs: '3.5 – 6.5 ms / kare',
    rootCause:
      'Gönderim iş parçacığı her karede on binlerce Step kaydını seri tarıyor, ardışık doku bariyerlerini ayrı sürücü çağrılarıyla gönderiyor, uncommitted_end için binlerce VirtualQuery çağırıyor ve değişen blokları iki geçişte kopyalıyordu.',
    rustOptimization:
      'VICTORY_CLOSED_PLAN=1 ile ListFront kapatma anında paralel hazırlanır; host/rec.rs ardışık bariyerleri birleştirir; VICTORY_HOLES_ONCE=30 VirtualQuery sonuçlarını 30 kare önbellekler; VICTORY_UNDER_FUSED=1 AVX-512F/AVX2 tek geçişte karşılaştırıp yazar; VICTORY_ASK_NORESET ve VICTORY_ASK_SPREAD eklendi.',
    switches: ['VICTORY_CLOSED_PLAN=1', 'VICTORY_JOIN_BARRIERS=1', 'VICTORY_HOLES_ONCE=30', 'VICTORY_UNDER_FUSED=1'],
    riskNote: 'Sıfır görsel risk — bellek eşleme/serbest bırakma olayları boşluk önbelleğini anında geçersiz kılar, bariyer birleştirici her komut öncesi otomatik boşaltır.',
    status: 'applied',
  },
];
