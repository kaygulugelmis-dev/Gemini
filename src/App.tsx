import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Cpu,
  FileText,
  Gauge,
  Moon,
  Search,
  SlidersHorizontal,
  Sun,
  Wrench,
} from 'lucide-react';
import {
  CPU_BOTTLENECKS,
  FRAME_STAGES,
  type CpuBottleneck,
  type ImpactLevel,
  type SubsystemCategory,
} from './data/bottlenecks';
import { SAMPLE_LOGS, parseVictoryLog } from './utils/logParser';
import {
  HARDWARE_PRESETS,
  computeTunedConfig,
  type DlssMode,
  type FrameGenMode,
  type HardwareProfile,
} from './utils/switchTuner';

type ActiveTab = 'overview' | 'bottlenecks' | 'logs' | 'tuner';

const IMPACT_LABELS: Record<ImpactLevel, string> = {
  critical: 'Kritik',
  high: 'Yüksek',
  medium: 'Orta',
};

const CATEGORY_LABELS: Record<SubsystemCategory, string> = {
  submission: 'Gönderim Hattı',
  memory: 'Bellek & Koruma',
  descriptors: 'Tanımlayıcı Yığını',
  streaming: 'Akış & DirectStorage',
  threading: 'İş Parçacığı',
};

const SEVERITY_TEXT_CLASSES: Record<'critical' | 'warning' | 'nominal', string> = {
  critical: 'text-red-600 dark:text-red-400',
  warning: 'text-amber-600 dark:text-amber-400',
  nominal: 'text-emerald-600 dark:text-emerald-400',
};

const SEVERITY_LABELS: Record<'critical' | 'warning' | 'nominal', string> = {
  critical: 'Kritik Darboğaz',
  warning: 'Uyarı',
  nominal: 'Normal',
};

const IMPACT_TEXT_CLASSES: Record<ImpactLevel, string> = {
  critical: 'text-red-600 dark:text-red-400',
  high: 'text-amber-600 dark:text-amber-400',
  medium: 'text-slate-600 dark:text-slate-300',
};

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [darkMode, setDarkMode] = useState<boolean>(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Overview state
  const [budgetFps, setBudgetFps] = useState<30 | 60>(30);
  const [selectedStageId, setSelectedStageId] = useState<string>(FRAME_STAGES[0].id);

  // Bottlenecks view state
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [impactFilter, setImpactFilter] = useState<ImpactLevel | 'all'>('all');
  const [categoryFilter, setCategoryFilter] = useState<SubsystemCategory | 'all'>('all');
  const [selectedBottleneckId, setSelectedBottleneckId] = useState<string>(CPU_BOTTLENECKS[0].id);

  // Log parser state
  const [logInput, setLogInput] = useState<string>(SAMPLE_LOGS.heavyCity.content);

  // Hardware switch tuner state (defaults to RTX 5080 + Ryzen 7 7700 + 32 GB)
  const [profile, setProfile] = useState<HardwareProfile>(HARDWARE_PRESETS[0].profile);
  const [outputFormat, setOutputFormat] = useState<'powershell' | 'build' | 'env'>('powershell');

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [darkMode]);

  const tuned = useMemo(() => computeTunedConfig(profile), [profile]);
  const parsedLog = useMemo(() => parseVictoryLog(logInput), [logInput]);

  const totalBeforeMs = useMemo(
    () => Math.round(FRAME_STAGES.reduce((acc, s) => acc + s.beforeMs, 0) * 10) / 10,
    []
  );
  const totalAfterMs = useMemo(
    () => Math.round(FRAME_STAGES.reduce((acc, s) => acc + s.afterMs, 0) * 10) / 10,
    []
  );
  const savedMs = Math.round((totalBeforeMs - totalAfterMs) * 10) / 10;
  const savedPct = Math.round((savedMs / totalBeforeMs) * 100);
  const budgetMs = budgetFps === 30 ? 33.3 : 16.6;

  const filteredBottlenecks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return CPU_BOTTLENECKS.filter((item) => {
      if (impactFilter !== 'all' && item.impact !== impactFilter) return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.subsystem.toLowerCase().includes(q) ||
        item.rootCause.toLowerCase().includes(q) ||
        item.switches.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [searchQuery, impactFilter, categoryFilter]);

  const selectedBottleneck: CpuBottleneck | undefined = useMemo(
    () =>
      filteredBottlenecks.find((b) => b.id === selectedBottleneckId) ?? filteredBottlenecks[0],
    [filteredBottlenecks, selectedBottleneckId]
  );

  const selectedStage = useMemo(
    () => FRAME_STAGES.find((s) => s.id === selectedStageId) ?? FRAME_STAGES[0],
    [selectedStageId]
  );

  const copyText = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 1800);
    } catch {
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1800);
    }
  };

  const navItems: { id: ActiveTab; label: string; icon: typeof Gauge }[] = [
    { id: 'overview', label: 'Genel Bakış', icon: Gauge },
    { id: 'bottlenecks', label: 'Darboğazlar', icon: Wrench },
    { id: 'logs', label: 'Log Çözümleyici', icon: FileText },
    { id: 'tuner', label: 'Switch Üretici', icon: SlidersHorizontal },
  ];

  const appliedPatchesCount = CPU_BOTTLENECKS.filter((b) => b.status === 'applied').length;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-[#0F172A] dark:text-slate-100">
      {/* Three-zone top navigation bar */}
      <header className="sticky top-0 z-20 flex items-center justify-between gap-8 px-6 h-16 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
        <button
          type="button"
          onClick={() => setActiveTab('overview')}
          className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
        >
          Victory CPU Studio
        </button>

        <nav
          aria-label="Ana Bölümler"
          className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300"
        >
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                  active
                    ? 'text-slate-900 dark:text-white border-blue-600 dark:border-blue-500'
                    : 'border-transparent hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => copyText(tuned.powershellCommand, 'header-cmd')}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
          >
            {copiedId === 'header-cmd' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedId === 'header-cmd' ? 'Kopyalandı' : 'Komutu Kopyala'}</span>
          </button>
        </div>
      </header>

      <div className="flex flex-1 min-h-0">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:flex-col w-60 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-4 py-6 justify-between">
          <div className="space-y-6">
            <div>
              <p className="px-3 mb-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                Analiz Modülleri
              </p>
              <div className="space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white'
                          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/70 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-6 border-t border-slate-200 dark:border-slate-800 px-3 space-y-2.5">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Aktif Donanım Özeti
              </p>
              <dl className="space-y-1.5 text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400">İş Parçacığı</dt>
                  <dd className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {profile.logicalThreads}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400">Profil</dt>
                  <dd className="font-mono text-slate-900 dark:text-slate-100">
                    {tuned.consoleProfile}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400">Wide Havuzu</dt>
                  <dd className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {tuned.wideThreads}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400">DStorage</dt>
                  <dd className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {tuned.dstorageWorkers}
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setDarkMode((prev) => !prev)}
              className="w-full flex items-center justify-between px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
            >
              <span>{darkMode ? 'Aydınlık Görünüm' : 'Koyu Görünüm'}</span>
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </aside>

        {/* Main Workspace */}
        <main className="flex-1 min-w-0 px-6 py-8 lg:px-10 max-w-6xl mx-auto w-full">
          {/* Mobile Navigation Bar */}
          <div className="flex md:hidden items-center gap-1 p-1 mb-6 bg-slate-200/70 dark:bg-slate-800 rounded-lg overflow-x-auto">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === item.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* VIEW 1: OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-8">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div className="space-y-1.5">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Victory / Foxhound · Tam Sistem CPU Analizi · Xbox Series → D3D12
                  </p>
                  <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                    CPU Gönderim Hattı Darboğaz Haritası
                  </h1>
                  <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
                    Yoğun sahnelerde (6.000–10.000 çizim) ekran kartı %33 boşta kalırken tek gönderim iş parçacığı kare süresini belirliyor. Aşağıda aşama bazlı mevcut maliyet ve uygulanan Rust optimizasyonlarının etkisi yer alır.
                  </p>
                </div>

                <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg shrink-0 self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => setBudgetFps(30)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      budgetFps === 30
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    30 FPS (33.3 ms)
                  </button>
                  <button
                    type="button"
                    onClick={() => setBudgetFps(60)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      budgetFps === 60
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    60 FPS (16.6 ms)
                  </button>
                </div>
              </div>

              {/* 4-column KPI Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Önceki CPU Duvarı (Ağır Sahne)</p>
                  <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-red-600 dark:text-red-400">
                    {totalBeforeMs.toFixed(1)} ms
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Hedef {budgetMs.toFixed(1)} ms bütçesini +{(totalBeforeMs - budgetMs).toFixed(1)} ms aşıyor
                  </p>
                </div>

                <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Optimize Edilmiş CPU Süresi</p>
                  <p
                    className={`mt-2 text-2xl font-bold font-mono tabular-nums ${
                      totalAfterMs <= budgetMs
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {totalAfterMs.toFixed(1)} ms
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {totalAfterMs <= budgetMs
                      ? `${budgetFps} FPS bütçesinin ${(budgetMs - totalAfterMs).toFixed(1)} ms altında`
                      : `60 FPS için ${(totalAfterMs - budgetMs).toFixed(1)} ms ek kesinti veya FG gerekir`}
                  </p>
                </div>

                <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Toplam Tahmini Kazanç</p>
                  <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                    −{savedMs.toFixed(1)} ms
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Gönderim iş parçacığında %{savedPct} yük azalması
                  </p>
                </div>

                <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Doğrudan Rust Çekirdek Yamaları</p>
                  <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                    {appliedPatchesCount} / {CPU_BOTTLENECKS.length}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    shadow · host · watch · descriptor · dstorage
                  </p>
                </div>
              </div>

              {/* Stage-by-Stage Comparison + Inspector */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
                <section className="lg:col-span-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                        Aşama Bazlı Kare Süresi Karşılaştırması
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Ayrıntısını görmek için herhangi bir aşamaya tıklayın · Referans: ağır sahne profili
                      </p>
                    </div>
                    <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400 shrink-0">
                      <span>Üst çubuk: Önceki</span>
                      <span aria-hidden="true">·</span>
                      <span>Alt çubuk: Optimize</span>
                    </div>
                  </div>

                  <div className="divide-y divide-slate-200/80 dark:divide-slate-800">
                    {FRAME_STAGES.map((stage) => {
                      const maxRef = 14;
                      const beforePct = Math.min(100, (stage.beforeMs / maxRef) * 100);
                      const afterPct = Math.min(100, (stage.afterMs / maxRef) * 100);
                      const delta = Math.round((stage.beforeMs - stage.afterMs) * 10) / 10;
                      const isSelected = stage.id === selectedStage.id;

                      return (
                        <button
                          key={stage.id}
                          type="button"
                          onClick={() => setSelectedStageId(stage.id)}
                          className={`w-full text-left py-4 px-2 -mx-2 rounded-md transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-slate-100/90 dark:bg-slate-800/70'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                          }`}
                        >
                          <div className="flex items-baseline justify-between gap-4 mb-2">
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                                {stage.label}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate">
                                {stage.subsystem}
                              </p>
                            </div>
                            <div className="text-right shrink-0 font-mono tabular-nums text-xs">
                              <span className="text-slate-500 dark:text-slate-400 line-through mr-2">
                                {stage.beforeMs.toFixed(1)} ms
                              </span>
                              <span className="font-semibold text-slate-900 dark:text-white mr-2">
                                {stage.afterMs.toFixed(1)} ms
                              </span>
                              <span className="text-emerald-600 dark:text-emerald-400">
                                (−{delta.toFixed(1)})
                              </span>
                            </div>
                          </div>
                          <div className="space-y-1.5">
                            <div className="h-2 w-full bg-slate-100 dark:bg-slate-800 rounded-sm overflow-hidden">
                              <div
                                className="h-full bg-slate-400 dark:bg-slate-600 rounded-sm"
                                style={{ width: `${beforePct}%` }}
                              />
                            </div>
                            <div className="h-2 w-full bg-slate-100 dark:bg-slate-800 rounded-sm overflow-hidden">
                              <div
                                className="h-full bg-blue-600 dark:bg-blue-500 rounded-sm"
                                style={{ width: `${afterPct}%` }}
                              />
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* Selected Stage Detail Panel */}
                <aside className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
                  <div className="space-y-1">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Seçili Aşama · {CATEGORY_LABELS[selectedStage.category]}
                    </p>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                      {selectedStage.label}
                    </h3>
                    <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                      {selectedStage.subsystem}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-4 py-4 border-y border-slate-200 dark:border-slate-800">
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Önce</p>
                      <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                        {selectedStage.beforeMs.toFixed(1)} ms
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Sonra</p>
                      <p className="text-lg font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                        {selectedStage.afterMs.toFixed(1)} ms
                      </p>
                    </div>
                  </div>

                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {selectedStage.note}
                  </p>

                  <div className="pt-2 flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setCategoryFilter(selectedStage.category);
                        setActiveTab('bottlenecks');
                      }}
                      className="w-full px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors cursor-pointer"
                    >
                      İlgili Rust Optimizasyonlarını İncele
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('tuner')}
                      className="w-full px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
                    >
                      Donanıma Göre Switch Üret
                    </button>
                  </div>
                </aside>
              </div>
            </div>
          )}

          {/* VIEW 2: BOTTLENECKS CATALOG */}
          {activeTab === 'bottlenecks' && (
            <div className="space-y-6">
              <div className="space-y-1.5">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Kod Tabanı Denetimi · {CPU_BOTTLENECKS.length} Doğrulanmış CPU Darboğazı
                </p>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                  Alt Sistem Darboğazları ve Uygulanan Rust Çözümleri
                </h1>
              </div>

              {/* Filter Toolbar */}
              <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Modül, switch veya kök neden ara..."
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
                    {(['all', 'critical', 'high', 'medium'] as const).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setImpactFilter(lvl)}
                        className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          impactFilter === lvl
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {lvl === 'all' ? 'Tüm Etkiler' : IMPACT_LABELS[lvl]}
                      </button>
                    ))}
                  </div>

                  <select
                    aria-label="Alt sistem filtresi"
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value as SubsystemCategory | 'all')}
                    className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 cursor-pointer"
                  >
                    <option value="all">Tüm Alt Sistemler</option>
                    {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {filteredBottlenecks.length === 0 ? (
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center space-y-3">
                  <p className="text-sm font-medium text-slate-900 dark:text-white">
                    Seçili filtrelere uyan darboğaz kaydı bulunamadı.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setImpactFilter('all');
                      setCategoryFilter('all');
                    }}
                    className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md cursor-pointer"
                  >
                    Filtreleri Sıfırla
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 items-start">
                  {/* High-Density Data Table */}
                  <div className="lg:col-span-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                          <th className="py-3 px-4 font-medium">Darboğaz ve Modül</th>
                          <th className="py-3 px-3 font-medium">Etki</th>
                          <th className="py-3 px-4 font-medium text-right">Tahmini Kazanç</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 text-sm">
                        {filteredBottlenecks.map((item) => {
                          const selected = selectedBottleneck?.id === item.id;
                          return (
                            <tr
                              key={item.id}
                              onClick={() => setSelectedBottleneckId(item.id)}
                              className={`transition-colors cursor-pointer ${
                                selected
                                  ? 'bg-blue-50/70 dark:bg-slate-800/80'
                                  : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                              }`}
                            >
                              <td className="py-3.5 px-4">
                                <p className="font-medium text-slate-900 dark:text-slate-100 leading-snug">
                                  {item.title}
                                </p>
                                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                  <span className="font-mono">{item.subsystem}</span>
                                  <span aria-hidden="true"> · </span>
                                  <span>{item.status === 'applied' ? 'Rust yaması uygulandı' : 'Switch ile yapılandırılır'}</span>
                                </p>
                              </td>
                              <td className={`py-3.5 px-3 text-xs font-semibold whitespace-nowrap ${IMPACT_TEXT_CLASSES[item.impact]}`}>
                                {IMPACT_LABELS[item.impact]}
                              </td>
                              <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                                {item.estimatedGainMs}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Detail Inspector */}
                  {selectedBottleneck && (
                    <aside className="lg:col-span-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
                      <div className="space-y-1.5">
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          <span className={`font-semibold ${IMPACT_TEXT_CLASSES[selectedBottleneck.impact]}`}>
                            {IMPACT_LABELS[selectedBottleneck.impact]}
                          </span>
                          <span aria-hidden="true"> · </span>
                          <span>{CATEGORY_LABELS[selectedBottleneck.category]}</span>
                          <span aria-hidden="true"> · </span>
                          <span>
                            {selectedBottleneck.status === 'applied' ? 'Kodda Uygulandı' : 'Ayarlanabilir'}
                          </span>
                        </p>
                        <h2 className="text-base font-semibold text-slate-900 dark:text-white leading-snug">
                          {selectedBottleneck.title}
                        </h2>
                        <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                          {selectedBottleneck.subsystem}
                        </p>
                      </div>

                      <div className="space-y-4 text-sm">
                        <div>
                          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                            Ölçülen Pay &amp; Kazanç
                          </p>
                          <p className="text-slate-800 dark:text-slate-200">
                            {selectedBottleneck.measuredShare} ·{' '}
                            <span className="font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                              {selectedBottleneck.estimatedGainMs}
                            </span>
                          </p>
                        </div>

                        <div>
                          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                            Kök Neden
                          </p>
                          <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                            {selectedBottleneck.rootCause}
                          </p>
                        </div>

                        <div>
                          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                            Teknik Çözüm
                          </p>
                          <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                            {selectedBottleneck.rustOptimization}
                          </p>
                        </div>

                        <div>
                          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                            İlgili Çalışma Zamanı Anahtarları
                          </p>
                          <p className="font-mono text-xs text-slate-800 dark:text-slate-200 leading-relaxed">
                            {selectedBottleneck.switches.join(' · ')}
                          </p>
                        </div>

                        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                          Doğruluk notu: {selectedBottleneck.riskNote}
                        </div>
                      </div>
                    </aside>
                  )}
                </div>
              )}
            </div>
          )}

          {/* VIEW 3: LOG PARSER */}
          {activeTab === 'logs' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div className="space-y-1.5">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Canlı Teşhis · %LOCALAPPDATA%\victory\logs\foxhound-*.log
                  </p>
                  <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                    Log ve Kare Süresi Çözümleyici
                  </h1>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {Object.entries(SAMPLE_LOGS).map(([key, sample]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setLogInput(sample.content)}
                      className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {sample.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setLogInput('')}
                    className="px-3 py-1.5 text-xs font-medium rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                  >
                    Temizle
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <label htmlFor="victory-log-input" className="text-sm font-semibold text-slate-900 dark:text-white">
                      Foxhound / Victory Log Çıktısı
                    </label>
                    <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {parsedLog ? `${parsedLog.lineCount} satır` : '0 satır'}
                    </span>
                  </div>
                  <textarea
                    id="victory-log-input"
                    value={logInput}
                    onChange={(e) => setLogInput(e.target.value)}
                    rows={14}
                    placeholder="foxhound-*.log içinden victory_gpu::frame_times, dstorage veya VICTORY_SUBMIT_SPLIT satırlarını buraya yapıştırın..."
                    className="w-full p-3 text-xs font-mono leading-relaxed rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500 resize-y"
                  />
                </div>

                <div className="space-y-4">
                  {!parsedLog ? (
                    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-3">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        Henüz log verisi girilmedi
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto leading-relaxed">
                        Kendi oyun oturumunuzdan <span className="font-mono">%LOCALAPPDATA%\victory\logs</span> altındaki son günlük dosyasını yapıştırın veya örnek bir ağır sahne günlüğü yükleyin.
                      </p>
                      <button
                        type="button"
                        onClick={() => setLogInput(SAMPLE_LOGS.heavyCity.content)}
                        className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md cursor-pointer"
                      >
                        Örnek Ağır Sahne Logunu Yükle
                      </button>
                    </div>
                  ) : (
                    <>
                      {/* Parsed Telemetry Strip */}
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                          <p className="text-xs text-slate-500 dark:text-slate-400">Medyan Kare</p>
                          <p className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                            {parsedLog.medianMs !== null ? `${parsedLog.medianMs.toFixed(1)} ms` : '—'}
                          </p>
                        </div>
                        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                          <p className="text-xs text-slate-500 dark:text-slate-400">p95 / p99</p>
                          <p className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                            {parsedLog.p95Ms !== null ? `${parsedLog.p95Ms.toFixed(1)}` : '—'} /{' '}
                            {parsedLog.p99Ms !== null ? `${parsedLog.p99Ms.toFixed(1)}` : '—'}
                          </p>
                        </div>
                        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                          <p className="text-xs text-slate-500 dark:text-slate-400">&gt;50 ms / &gt;100 ms</p>
                          <p className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                            {parsedLog.over50Count} / {parsedLog.over100Count}
                          </p>
                        </div>
                      </div>

                      {/* Diagnoses */}
                      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-200 dark:divide-slate-800">
                        {parsedLog.findings.map((finding, idx) => (
                          <div key={idx} className="p-4 space-y-1.5">
                            <p className={`text-xs font-semibold ${SEVERITY_TEXT_CLASSES[finding.severity]}`}>
                              {SEVERITY_LABELS[finding.severity]}
                            </p>
                            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                              {finding.title}
                            </h3>
                            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                              {finding.detail}
                            </p>
                            <p className="text-xs font-medium text-slate-900 dark:text-slate-100 pt-1">
                              Öneri: {finding.action}
                            </p>
                          </div>
                        ))}
                      </div>

                      {/* Recommended Switches from Log */}
                      {Object.keys(parsedLog.recommendedSwitches).length > 0 && (
                        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-semibold text-slate-900 dark:text-white">
                              Bu Log İçin Önerilen Acil Switch Ekleri
                            </p>
                            <button
                              type="button"
                              onClick={() => {
                                const text = Object.entries(parsedLog.recommendedSwitches)
                                  .map(([k, v]) => `${k}='${v}'`)
                                  .join('; ');
                                copyText(`-More @{ ${text} }`, 'log-switches');
                              }}
                              className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                            >
                              {copiedId === 'log-switches' ? (
                                <Check className="w-3.5 h-3.5" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              <span>{copiedId === 'log-switches' ? 'Kopyalandı' : 'Kopyala'}</span>
                            </button>
                          </div>
                          <pre className="p-3 text-xs font-mono rounded-md bg-slate-50 dark:bg-[#0F172A] text-slate-800 dark:text-slate-200 overflow-x-auto">
                            {`-More @{ ${Object.entries(parsedLog.recommendedSwitches)
                              .map(([k, v]) => `${k}='${v}'`)
                              .join('; ')} }`}
                          </pre>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* VIEW 4: HARDWARE SWITCH TUNER */}
          {activeTab === 'tuner' && (
            <div className="space-y-6">
              <div className="space-y-1.5">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Donanım Profili · İş Parçacığı ve Bellek Dengeleme
                </p>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                  İşlemciye Özel VICTORY_* Switch Yapılandırıcı
                </h1>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {HARDWARE_PRESETS.map((preset) => {
                  const isActive =
                    profile.logicalThreads === preset.profile.logicalThreads &&
                    profile.vramGb === preset.profile.vramGb &&
                    profile.hybridCores === preset.profile.hybridCores &&
                    profile.avx512 === preset.profile.avx512 &&
                    profile.zeroCopyOffload === preset.profile.zeroCopyOffload &&
                    profile.frameGen === preset.profile.frameGen;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setProfile(preset.profile)}
                      className={`text-left p-3.5 rounded-lg border transition-colors cursor-pointer ${
                        isActive
                          ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <p className="text-xs font-semibold text-slate-900 dark:text-white">{preset.label}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{preset.subtitle}</p>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
                {/* Controls Panel */}
                <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                    <Cpu className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    <span>Sistem Özellikleriniz</span>
                  </div>

                  <div className="space-y-2">
                    <div className="flex justify-between text-xs">
                      <label htmlFor="threads-range" className="text-slate-600 dark:text-slate-300 font-medium">
                        Mantıksal İş Parçacığı (Threads)
                      </label>
                      <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                        {profile.logicalThreads}
                      </span>
                    </div>
                    <input
                      id="threads-range"
                      type="range"
                      min={6}
                      max={32}
                      step={2}
                      value={profile.logicalThreads}
                      onChange={(e) =>
                        setProfile((prev) => ({
                          ...prev,
                          logicalThreads: Number(e.target.value),
                        }))
                      }
                      className="w-full accent-blue-600 cursor-pointer"
                    />
                    <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-400">
                      <span>6</span>
                      <span>12</span>
                      <span>16</span>
                      <span>24</span>
                      <span>32</span>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs font-medium text-slate-600 dark:text-slate-300">RAM Kapasitesi</p>
                    <div className="grid grid-cols-3 gap-1.5">
                      {([16, 32, 64] as const).map((ram) => (
                        <button
                          key={ram}
                          type="button"
                          onClick={() => setProfile((prev) => ({ ...prev, ramGb: ram }))}
                          className={`py-1.5 text-xs font-mono tabular-nums font-medium rounded-md border transition-colors cursor-pointer ${
                            profile.ramGb === ram
                              ? 'border-blue-600 bg-blue-600 text-white'
                              : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          {ram} GB
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs font-medium text-slate-600 dark:text-slate-300">Ekran Kartı VRAM</p>
                    <div className="grid grid-cols-4 gap-1.5">
                      {([8, 12, 16, 24] as const).map((vram) => (
                        <button
                          key={vram}
                          type="button"
                          onClick={() => setProfile((prev) => ({ ...prev, vramGb: vram }))}
                          className={`py-1.5 text-xs font-mono tabular-nums font-medium rounded-md border transition-colors cursor-pointer ${
                            profile.vramGb === vram
                              ? 'border-blue-600 bg-blue-600 text-white'
                              : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          {vram} GB
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs font-medium text-slate-600 dark:text-slate-300">GPU Üreticisi</p>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(['nvidia', 'amd'] as const).map((vendor) => (
                        <button
                          key={vendor}
                          type="button"
                          onClick={() => setProfile((prev) => ({ ...prev, gpuVendor: vendor }))}
                          className={`py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                            profile.gpuVendor === vendor
                              ? 'border-blue-600 bg-blue-600 text-white'
                              : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          {vendor === 'nvidia' ? 'NVIDIA RTX' : 'AMD Radeon'}
                        </button>
                      ))}
                    </div>
                  </div>

                  {profile.gpuVendor === 'nvidia' && (
                    <>
                      <div className="space-y-2">
                        <p className="text-xs font-medium text-slate-600 dark:text-slate-300">DLSS Modu (Preset K)</p>
                        <div className="grid grid-cols-4 gap-1.5">
                          {(['dlaa', 'quality', 'balanced', 'off'] as DlssMode[]).map((mode) => (
                            <button
                              key={mode}
                              type="button"
                              onClick={() => setProfile((prev) => ({ ...prev, dlssMode: mode }))}
                              className={`py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                                profile.dlssMode === mode
                                  ? 'border-blue-600 bg-blue-600 text-white'
                                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                              }`}
                            >
                              {mode === 'dlaa' ? 'DLAA' : mode === 'quality' ? 'Quality' : mode === 'balanced' ? 'Balanced' : 'Kapalı'}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-2">
                        <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                          DLSS Frame Generation (RTX 50 MFG)
                        </p>
                        <div className="grid grid-cols-4 gap-1.5">
                          {(['off', '2', '3', '4'] as FrameGenMode[]).map((fg) => (
                            <button
                              key={fg}
                              type="button"
                              onClick={() => setProfile((prev) => ({ ...prev, frameGen: fg }))}
                              className={`py-1.5 text-xs font-mono tabular-nums font-medium rounded-md border transition-colors cursor-pointer ${
                                profile.frameGen === fg
                                  ? 'border-blue-600 bg-blue-600 text-white'
                                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                              }`}
                            >
                              {fg === 'off' ? 'Kapalı' : `${fg}x`}
                            </button>
                          ))}
                        </div>
                      </div>
                    </>
                  )}

                  <div className="space-y-2">
                    <p className="text-xs font-medium text-slate-600 dark:text-slate-300">Temel Kare Hızı (CPU)</p>
                    <div className="grid grid-cols-3 gap-1.5">
                      {([30, 40, 60] as const).map((fps) => (
                        <button
                          key={fps}
                          type="button"
                          onClick={() => setProfile((prev) => ({ ...prev, targetFps: fps }))}
                          className={`py-1.5 text-xs font-mono tabular-nums font-medium rounded-md border transition-colors cursor-pointer ${
                            profile.targetFps === fps
                              ? 'border-blue-600 bg-blue-600 text-white'
                              : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          {fps} FPS
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
                    <label className="flex items-center justify-between gap-3 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                      <span>Sıfır-Kopya GPU Yük Aktarımı (PORT_CONSTANTS + INPLACE=1)</span>
                      <input
                        type="checkbox"
                        checked={profile.zeroCopyOffload}
                        onChange={(e) =>
                          setProfile((prev) => ({ ...prev, zeroCopyOffload: e.target.checked }))
                        }
                        className="w-4 h-4 accent-blue-600 cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-3 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                      <span>AVX-512 Destekli İşlemci (Ryzen 7000/9000 Zen 4/5)</span>
                      <input
                        type="checkbox"
                        checked={profile.avx512}
                        onChange={(e) =>
                          setProfile((prev) => ({ ...prev, avx512: e.target.checked }))
                        }
                        className="w-4 h-4 accent-blue-600 cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-3 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                      <span>Hibrit P-Core + E-Core İşlemci (Intel 12.–14. Nesil)</span>
                      <input
                        type="checkbox"
                        checked={profile.hybridCores}
                        onChange={(e) =>
                          setProfile((prev) => ({ ...prev, hybridCores: e.target.checked }))
                        }
                        className="w-4 h-4 accent-blue-600 cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-3 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                      <span>Kare Süresi Kararlılığını Önceliklendir</span>
                      <input
                        type="checkbox"
                        checked={profile.prioritizeStability}
                        onChange={(e) =>
                          setProfile((prev) => ({
                            ...prev,
                            prioritizeStability: e.target.checked,
                          }))
                        }
                        className="w-4 h-4 accent-blue-600 cursor-pointer"
                      />
                    </label>
                  </div>
                </section>

                {/* Output & Table */}
                <section className="lg:col-span-2 space-y-5">
                  {tuned.warnings.length > 0 && (
                    <div className="rounded-lg border border-amber-300/70 dark:border-amber-700/60 bg-amber-50/70 dark:bg-amber-950/30 p-4 space-y-1.5">
                      <p className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                        Donanım Sınırı ve Yapılandırma Notu
                      </p>
                      {tuned.warnings.map((w, i) => (
                        <p key={i} className="text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                          {w}
                        </p>
                      ))}
                    </div>
                  )}

                  {/* Command Block */}
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
                        <button
                          type="button"
                          onClick={() => setOutputFormat('powershell')}
                          className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                            outputFormat === 'powershell'
                              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          play-foxhound.ps1
                        </button>
                        <button
                          type="button"
                          onClick={() => setOutputFormat('build')}
                          className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                            outputFormat === 'build'
                              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          Zen 4 / Yerel Derleme
                        </button>
                        <button
                          type="button"
                          onClick={() => setOutputFormat('env')}
                          className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                            outputFormat === 'env'
                              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          Ortam Değişkenleri
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          copyText(
                            outputFormat === 'powershell'
                              ? tuned.powershellCommand
                              : outputFormat === 'build'
                                ? tuned.buildCommand
                                : tuned.envBlock,
                            'tuner-copy'
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                      >
                        {copiedId === 'tuner-copy' ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedId === 'tuner-copy' ? 'Kopyalandı' : 'Çıktıyı Kopyala'}</span>
                      </button>
                    </div>

                    <pre className="p-4 text-xs font-mono leading-relaxed rounded-md bg-slate-50 dark:bg-[#0F172A] text-slate-800 dark:text-slate-200 overflow-x-auto whitespace-pre-wrap break-all">
                      {outputFormat === 'powershell'
                        ? tuned.powershellCommand
                        : outputFormat === 'build'
                          ? tuned.buildCommand
                          : tuned.envBlock}
                    </pre>
                  </div>

                  {/* Generated Switch Rationale Table */}
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                          <th className="py-3 px-4 font-medium">Anahtar</th>
                          <th className="py-3 px-3 font-medium">Değer</th>
                          <th className="py-3 px-4 font-medium">CPU Etkisi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 text-xs">
                        {tuned.switches.map((sw) => (
                          <tr key={sw.key} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                            <td className="py-2.5 px-4 font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                              {sw.key}
                            </td>
                            <td className="py-2.5 px-3 font-mono tabular-nums text-blue-600 dark:text-blue-400 whitespace-nowrap">
                              {sw.value}
                            </td>
                            <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300 leading-relaxed">
                              {sw.reason}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
