import { Bell, Check, ExternalLink, Plus, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  Airline,
  City,
  Country,
  DealGrade,
  DepartureAirportCode,
  IntegrationStatus,
  NotificationItem,
  SearchLog,
  TripType,
  UserSettings,
  WatchlistItem,
} from '../types/flight';
import {
  diffDaysKst,
  formatKrw,
  getBookingSourceMeta,
  getTripDurationDays,
} from '../utils/flightCalc';
import { DealGradeTag } from './GradeBadge';

export interface TelegramTestResult {
  sent: boolean;
  reason?: string;
  previewText: string;
  chatId?: string;
  serverTokenConfigured?: boolean;
}

interface SettingsViewProps {
  settings: UserSettings;
  countries: Country[];
  cities: City[];
  airlines: Airline[];
  watchlist: WatchlistItem[];
  notifications: NotificationItem[];
  searchLogs: SearchLog[];
  integrationStatus: IntegrationStatus;
  onSaveSettings: (patch: Partial<UserSettings>) => Promise<void>;
  onAddWatchlist: (payload: {
    departureAirport: DepartureAirportCode;
    cityCode: string;
    countryCode: string;
    tripType: TripType;
    includeBaggage: boolean;
    targetPriceKrw: number;
  }) => Promise<void>;
  onDeleteWatchlist: (id: string) => Promise<void>;
  onAddCountry: (payload: { code: string; nameKo: string; region: string }) => Promise<void>;
  onToggleCountry: (code: string, isActive: boolean) => Promise<void>;
  onAddAirline: (payload: { code: string; nameKo: string; type: 'FSC' | 'LCC'; officialUrl: string }) => Promise<void>;
  onToggleAirline: (code: string, isMonitored: boolean) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
  onRunScan: (mode: '전체 탐색' | '집중 추적') => Promise<void>;
  onTestTelegram: (payload: { chatId?: string; botToken?: string }) => Promise<TelegramTestResult>;
  onResetSeed: () => Promise<void>;
  focusSection?: 'notification-history' | null;
  onFocusSectionHandled?: () => void;
}

export function SettingsView({
  settings,
  countries,
  cities,
  airlines,
  watchlist,
  notifications,
  searchLogs,
  integrationStatus,
  onSaveSettings,
  onAddWatchlist,
  onDeleteWatchlist,
  onAddCountry,
  onToggleCountry,
  onAddAirline,
  onToggleAirline,
  onMarkAllRead,
  onRunScan,
  onTestTelegram,
  onResetSeed,
  focusSection,
  onFocusSectionHandled,
}: SettingsViewProps) {
  const [savedNotice, setSavedNotice] = useState(false);
  const [highlightHistory, setHighlightHistory] = useState(false);
  const [browserPermission, setBrowserPermission] = useState<string>(
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );

  useEffect(() => {
    if (focusSection !== 'notification-history') return;
    const timer = window.setTimeout(() => {
      const el = document.getElementById('notification-history');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        setHighlightHistory(true);
      }
      onFocusSectionHandled?.();
    }, 60);
    const clearTimer = window.setTimeout(() => {
      setHighlightHistory(false);
    }, 2200);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(clearTimer);
    };
  }, [focusSection, onFocusSectionHandled]);
  const [testBotToken, setTestBotToken] = useState('');
  const [telegramTesting, setTelegramTesting] = useState(false);
  const [telegramTestResult, setTelegramTestResult] = useState<TelegramTestResult | null>(null);
  const [discoveringChats, setDiscoveringChats] = useState(false);
  const [discoverInfo, setDiscoverInfo] = useState<{
    ok: boolean;
    botUsername?: string;
    chats: Array<{ chatId: string; type: string; label: string; username?: string }>;
    reason?: string;
  } | null>(null);

  // New country / airline / watchlist inputs
  const [chatIdDraft, setChatIdDraft] = useState(settings.alertChannels.telegramChatId);
  const [emailDraft, setEmailDraft] = useState(settings.alertChannels.emailAddress);
  const [maxCountDraft, setMaxCountDraft] = useState(String(settings.watchlistMaxCount));
  const [excludeCountryInput, setExcludeCountryInput] = useState('');
  const [newCountryCode, setNewCountryCode] = useState('');
  const [newCountryName, setNewCountryName] = useState('');
  const [newAirlineCode, setNewAirlineCode] = useState('');
  const [newAirlineName, setNewAirlineName] = useState('');
  const [wlDepAirport, setWlDepAirport] = useState<DepartureAirportCode>('ICN');
  const [wlCityCode, setWlCityCode] = useState<string>(cities[0]?.code ?? 'FUK');
  const [wlTripType, setWlTripType] = useState<TripType>('roundtrip');
  const [wlTargetPrice, setWlTargetPrice] = useState<string>('200000');
  const [wlError, setWlError] = useState<string | null>(null);
  const [wlAdding, setWlAdding] = useState(false);

  useEffect(() => {
    setChatIdDraft(settings.alertChannels.telegramChatId);
  }, [settings.alertChannels.telegramChatId]);

  useEffect(() => {
    setEmailDraft(settings.alertChannels.emailAddress);
  }, [settings.alertChannels.emailAddress]);

  useEffect(() => {
    setMaxCountDraft(String(settings.watchlistMaxCount));
  }, [settings.watchlistMaxCount]);

  const excludedCountrySet = new Set(
    (settings.excludedCountryCodes ?? []).map((c) => c.toUpperCase())
  );
  for (const c of countries) {
    if (!c.isActive) excludedCountrySet.add(c.code.toUpperCase());
  }
  const activeCitiesForWatchlist = cities.filter(
    (c) =>
      !excludedCountrySet.has(c.countryCode.toUpperCase()) &&
      c.directAirportsFromKr.includes(wlDepAirport)
  );
  const effectiveWlCityCode = activeCitiesForWatchlist.some((c) => c.code === wlCityCode)
    ? wlCityCode
    : activeCitiesForWatchlist[0]?.code ?? wlCityCode;

  const excludeSuggestions = (() => {
    const tokens = excludeCountryInput
      .split(',')
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);
    const last = tokens[tokens.length - 1] ?? '';
    if (!last) return [];
    return countries.filter(
      (c) =>
        !excludedCountrySet.has(c.code.toUpperCase()) &&
        (c.nameKo.toLowerCase().includes(last) || c.code.toLowerCase() === last)
    );
  })();

  const handleSave = async (patch: Partial<UserSettings>) => {
    await onSaveSettings(patch);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const toggleAirport = (code: DepartureAirportCode) => {
    const exists = settings.selectedAirports.includes(code);
    const next = exists
      ? settings.selectedAirports.filter((c) => c !== code)
      : [...settings.selectedAirports, code];
    if (next.length === 0) return;
    handleSave({ selectedAirports: next });
  };

  const requestBrowserNotification = async () => {
    if (typeof Notification === 'undefined') return;
    const perm = await Notification.requestPermission();
    setBrowserPermission(perm);
    if (perm === 'granted') {
      new Notification('[AirRadar KR · 브라우저 알림 활성화]', {
        body: '목표 가격 및 S·A급 특가 도달 시 브라우저 알림으로 안내해 드립니다.',
      });
    }
  };

  return (
    <div className="space-y-8">
      {/* Free Live Flight API Status (Read-only Secrets status, no API key inputs) */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              무료 실시간 항공권 API 연동 현황 (하루 2회 탐색 기준)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              보안을 위해 API 키는 화면에 입력하지 않고 AI Studio Secrets(환경변수)에 등록하면 서버가 자동으로 연동합니다.
            </p>
          </div>
          <span className="font-mono text-xs text-slate-600">
            현재 모드: {integrationStatus.activeMode === 'HYBRID_LIVE' ? '실시간 API 연동' : '실시간 API 미설정'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div className="p-3.5 rounded-md border border-slate-200 bg-slate-50 space-y-1">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-900">1순위 주력: Travelpayouts Data API</span>
              <span
                className={`font-mono font-semibold ${
                  integrationStatus.travelpayoutsConfigured ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {integrationStatus.travelpayoutsConfigured ? '연동됨' : '미설정'}
              </span>
            </div>
            <p className="text-slate-600">
              하루 2회(09:00·21:00 KST) 전체·관심 노선 탐색용 · 무료 가입 후{' '}
              <span className="font-mono">TRAVELPAYOUTS_TOKEN</span> 등록 (월 소진 한도 없음)
            </p>
          </div>

          <div className="p-3.5 rounded-md border border-slate-200 bg-slate-50 space-y-1">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-900">2순위 정밀 검증: SerpApi Google Flights</span>
              <span
                className={`font-mono font-semibold ${
                  integrationStatus.serpapiConfigured ? 'text-emerald-700' : 'text-slate-500'
                }`}
              >
                {integrationStatus.serpapiConfigured ? '연동됨' : '미설정 (선택)'}
              </span>
            </div>
            <p className="text-slate-600">
              구글 항공 실시간 가격·국내 LCC 정밀 확인용 · 무료 월 250회{' '}
              <span className="font-mono">SERPAPI_KEY</span> 등록
            </p>
          </div>
        </div>
      </section>

      {/* Core Search & Alert Settings */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">검색 조건 및 자동 알림 설정</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              최소 출발일 10일 이후 조건 및 직항 전용 필터는 시스템 전체에 공통 적용됩니다.
            </p>
          </div>
          {savedNotice && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
              <Check className="w-4 h-4" />
              저장됨
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {/* Airports */}
          <div className="space-y-2">
            <span className="text-xs font-semibold text-slate-700 block">기본 출발 공항</span>
            <div className="flex flex-wrap gap-2">
              {(['ICN', 'GMP', 'CJJ', 'PUS'] as DepartureAirportCode[]).map((code) => {
                const active = settings.selectedAirports.includes(code);
                const label =
                  code === 'ICN'
                    ? '인천(ICN)'
                    : code === 'GMP'
                    ? '김포(GMP)'
                    : code === 'CJJ'
                    ? '청주(CJJ)'
                    : '김해(PUS)';
                return (
                  <button
                    key={code}
                    onClick={() => toggleAirport(code)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                      active
                        ? 'bg-blue-700 text-white border-blue-700'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Search Window */}
          <label className="block space-y-2">
            <span className="text-xs font-semibold text-slate-700 block">기본 검색 기간 (KST)</span>
            <select
              value={settings.searchWindowDays}
              onChange={(e) => handleSave({ searchWindowDays: Number(e.target.value) as 30 | 60 | 90 | 180 })}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
            >
              <option value={30}>오늘부터 30일 이내</option>
              <option value={60}>오늘부터 60일 이내 (기본)</option>
              <option value={90}>오늘부터 90일 이내</option>
              <option value={180}>오늘부터 180일 이내 (1~6개월 비수기 포함)</option>
            </select>
          </label>

          {/* Minimum Days Until Departure (>= 10) */}
          <label className="block space-y-2">
            <span className="text-xs font-semibold text-slate-700 block">
              최소 출발 잔여 일수 (10일 이상 강제)
            </span>
            <input
              type="number"
              min={10}
              max={60}
              value={settings.minDaysUntilDeparture}
              onChange={(e) =>
                handleSave({ minDaysUntilDeparture: Math.max(10, Number(e.target.value) || 10) })
              }
              className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg"
            />
          </label>

          {/* Max Ticket Price - Roundtrip & Oneway */}
          <div className="space-y-2 md:col-span-2 lg:col-span-1">
            <span className="text-xs font-semibold text-slate-700 block">
              최대 항공권 예산 (성인 1인 · 탐색 필터 기본값 연동)
            </span>
            <div className="grid grid-cols-2 gap-2.5">
              <label className="block">
                <span className="text-[11px] text-slate-500 block mb-1">왕복 기준 (원)</span>
                <input
                  type="number"
                  step={10000}
                  min={50000}
                  value={settings.maxTicketPriceKrw}
                  onChange={(e) =>
                    handleSave({ maxTicketPriceKrw: Math.max(50000, Number(e.target.value) || 500000) })
                  }
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-[11px] text-slate-500 block mb-1">편도 기준 (원)</span>
                <input
                  type="number"
                  step={10000}
                  min={30000}
                  value={settings.maxOnewayPriceKrw}
                  onChange={(e) =>
                    handleSave({ maxOnewayPriceKrw: Math.max(30000, Number(e.target.value) || 250000) })
                  }
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-lg"
                />
              </label>
            </div>
          </div>

          {/* Watchlist Max Count */}
          <div className="space-y-2">
            <span className="text-xs font-semibold text-slate-700 block">
              관심 노선 최대 등록 수 (현재 {watchlist.length} / {settings.watchlistMaxCount}개)
            </span>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={50}
                value={maxCountDraft}
                onChange={(e) => setMaxCountDraft(e.target.value)}
                onBlur={() => {
                  const parsed = Math.min(50, Math.max(1, Math.round(Number(maxCountDraft) || settings.watchlistMaxCount)));
                  setMaxCountDraft(String(parsed));
                  if (parsed !== settings.watchlistMaxCount) {
                    handleSave({ watchlistMaxCount: parsed });
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    const parsed = Math.min(50, Math.max(1, Math.round(Number(maxCountDraft) || settings.watchlistMaxCount)));
                    setMaxCountDraft(String(parsed));
                    handleSave({ watchlistMaxCount: parsed });
                  }
                }}
                aria-label="관심 노선 최대 등록 수"
                className="flex-1 px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg"
              />
              <button
                type="button"
                onClick={() => {
                  const parsed = Math.min(50, Math.max(1, Math.round(Number(maxCountDraft) || settings.watchlistMaxCount)));
                  setMaxCountDraft(String(parsed));
                  handleSave({ watchlistMaxCount: parsed });
                }}
                className="px-3 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 whitespace-nowrap"
              >
                저장
              </button>
            </div>
            <span className="text-[11px] text-slate-500 block">
              1~50개까지 지정해 추적할 수 있습니다. (입력 후 저장 또는 포커스 이동 시 반영)
            </span>
          </div>

          {/* Default Baggage */}
          <div className="space-y-2">
            <span className="text-xs font-semibold text-slate-700 block">실결제가 기본 수하물 기준</span>
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 pt-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.requireCheckedBaggage}
                onChange={(e) => handleSave({ requireCheckedBaggage: e.target.checked })}
                className="rounded border-slate-300 text-blue-700"
              />
              <span>위탁 수하물 미포함 운임에 수하물 비용 자동 합산</span>
            </label>
          </div>
        </div>

        {/* Schedules & Alert Channels */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-4 border-t border-slate-100">
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">자동 검색 주기</h3>
            <div className="grid grid-cols-3 gap-3 text-xs">
              <label className="block">
                <span className="text-slate-500 block mb-1">전체 탐색</span>
                <select
                  value={settings.scanSchedules.fullExplorePerDay}
                  onChange={(e) =>
                    handleSave({
                      scanSchedules: {
                        ...settings.scanSchedules,
                        fullExplorePerDay: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md bg-white"
                >
                  <option value={1}>하루 1회</option>
                  <option value={2}>하루 2회 (권장)</option>
                  <option value={4}>하루 4회</option>
                </select>
              </label>
              <label className="block">
                <span className="text-slate-500 block mb-1">관심 노선 추적</span>
                <select
                  value={settings.scanSchedules.watchlistIntervalHours}
                  onChange={(e) =>
                    handleSave({
                      scanSchedules: {
                        ...settings.scanSchedules,
                        watchlistIntervalHours: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md bg-white"
                >
                  <option value={1}>1시간 간격</option>
                  <option value={2}>2시간 간격 (권장)</option>
                  <option value={3}>3시간 간격</option>
                </select>
              </label>
              <label className="block">
                <span className="text-slate-500 block mb-1">프로모션 확인</span>
                <select
                  value={settings.scanSchedules.promoChecksPerDay}
                  onChange={(e) =>
                    handleSave({
                      scanSchedules: {
                        ...settings.scanSchedules,
                        promoChecksPerDay: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md bg-white"
                >
                  <option value={1}>하루 1회</option>
                  <option value={2}>하루 2회 (권장)</option>
                </select>
              </label>
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">알림 수신 수단</h3>
            <div className="space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.alertChannels.webBrowser}
                    onChange={(e) =>
                      handleSave({
                        alertChannels: { ...settings.alertChannels, webBrowser: e.target.checked },
                      })
                    }
                    className="rounded border-slate-300 text-blue-700"
                  />
                  <span>웹 브라우저 알림 (권한: {browserPermission})</span>
                </label>
                <button
                  onClick={requestBrowserNotification}
                  className="px-2.5 py-1 rounded border border-slate-200 hover:bg-slate-50 text-xs font-medium"
                >
                  브라우저 알림 테스트
                </button>
              </div>

              <div className="flex items-center gap-2">
                <label className="inline-flex items-center gap-2 shrink-0 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.alertChannels.email}
                    onChange={(e) =>
                      handleSave({
                        alertChannels: { ...settings.alertChannels, email: e.target.checked },
                      })
                    }
                    className="rounded border-slate-300 text-blue-700"
                  />
                  <span>이메일</span>
                </label>
                <input
                  type="email"
                  value={emailDraft}
                  onChange={(e) => setEmailDraft(e.target.value)}
                  onBlur={() => {
                    const trimmed = emailDraft.trim();
                    if (trimmed !== settings.alertChannels.emailAddress) {
                      handleSave({
                        alertChannels: { ...settings.alertChannels, emailAddress: trimmed },
                      });
                    }
                  }}
                  placeholder="alert@example.com"
                  className="flex-1 px-2.5 py-1 border border-slate-200 rounded text-xs"
                />
              </div>

              <div className="space-y-2.5 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-2 shrink-0 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.alertChannels.telegram}
                      onChange={(e) =>
                        handleSave({
                          alertChannels: {
                            ...settings.alertChannels,
                            telegram: e.target.checked,
                            telegramChatId: chatIdDraft.trim() || settings.alertChannels.telegramChatId,
                          },
                        })
                      }
                      className="rounded border-slate-300 text-blue-700"
                    />
                    <span className="font-medium text-slate-800">텔레그램 자동 알림</span>
                  </label>
                  <input
                    type="text"
                    value={chatIdDraft}
                    onChange={(e) => setChatIdDraft(e.target.value)}
                    onBlur={() => {
                      const trimmed = chatIdDraft.trim();
                      if (trimmed !== settings.alertChannels.telegramChatId) {
                        handleSave({
                          alertChannels: {
                            ...settings.alertChannels,
                            telegram: trimmed ? true : settings.alertChannels.telegram,
                            telegramChatId: trimmed,
                          },
                        });
                      }
                    }}
                    placeholder="숫자 Chat ID (예: 7378310960)"
                    className="flex-1 min-w-[140px] px-2.5 py-1 border border-slate-200 rounded text-xs font-mono"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      handleSave({
                        alertChannels: {
                          ...settings.alertChannels,
                          telegram: true,
                          telegramChatId: chatIdDraft.trim(),
                        },
                      })
                    }
                    className="px-2.5 py-1 rounded bg-slate-900 text-white hover:bg-slate-800 text-xs font-medium whitespace-nowrap"
                  >
                    ID 저장
                  </button>
                  <button
                    type="button"
                    disabled={discoveringChats}
                    onClick={async () => {
                      setDiscoveringChats(true);
                      try {
                        const resp = await fetch('/api/notifications/telegram-discover', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ botToken: testBotToken || undefined }),
                        });
                        const data = (await resp.json()) as {
                          ok: boolean;
                          botUsername?: string;
                          chats: Array<{ chatId: string; type: string; label: string; username?: string }>;
                          reason?: string;
                        };
                        setDiscoverInfo(data);
                        if (data.ok && data.chats.length === 1) {
                          setChatIdDraft(data.chats[0].chatId);
                          await handleSave({
                            alertChannels: {
                              ...settings.alertChannels,
                              telegram: true,
                              telegramChatId: data.chats[0].chatId,
                            },
                          });
                        }
                      } finally {
                        setDiscoveringChats(false);
                      }
                    }}
                    className="px-2.5 py-1 rounded border border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100 text-xs font-medium whitespace-nowrap disabled:opacity-50"
                  >
                    {discoveringChats ? '조회 중...' : 'Chat ID 자동 조회'}
                  </button>
                  <button
                    type="button"
                    disabled={telegramTesting}
                    onClick={async () => {
                      setTelegramTesting(true);
                      try {
                        const effectiveId = chatIdDraft.trim() || settings.alertChannels.telegramChatId;
                        if (effectiveId && effectiveId !== settings.alertChannels.telegramChatId) {
                          await handleSave({
                            alertChannels: {
                              ...settings.alertChannels,
                              telegram: true,
                              telegramChatId: effectiveId,
                            },
                          });
                        }
                        const res = await onTestTelegram({
                          chatId: effectiveId,
                          botToken: testBotToken || undefined,
                        });
                        setTelegramTestResult(res);
                      } finally {
                        setTelegramTesting(false);
                      }
                    }}
                    className="px-2.5 py-1 rounded border border-slate-200 hover:bg-slate-50 text-xs font-medium whitespace-nowrap disabled:opacity-50"
                  >
                    {telegramTesting ? '발송 중...' : '텔레그램 알림 테스트'}
                  </button>
                </div>

                {/* S-grade & A-grade automatic Telegram trigger checkboxes */}
                <div className="flex flex-wrap items-center gap-4 pl-5 text-xs text-slate-700">
                  <span className="text-slate-500">자동 발송 대상 등급:</span>
                  {(['S급', 'A급'] as DealGrade[]).map((grade) => {
                    const currentGrades = settings.alertChannels.autoAlertGrades ?? ['S급', 'A급'];
                    const checked = currentGrades.includes(grade);
                    return (
                      <label key={grade} className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? Array.from(new Set([...currentGrades, grade]))
                              : currentGrades.filter((g) => g !== grade);
                            handleSave({
                              alertChannels: {
                                ...settings.alertChannels,
                                autoAlertGrades: next,
                              },
                            });
                          }}
                          className="rounded border-slate-300 text-blue-700"
                        />
                        <span>
                          {grade} ({grade === 'S급' ? '40%↑ 할인' : '30%↑ 할인'})
                        </span>
                      </label>
                    );
                  })}
                  <span className="text-[11px] text-emerald-700 font-medium">
                    {settings.alertChannels.telegram && settings.alertChannels.telegramChatId
                      ? `수신 대기 중 (${settings.alertChannels.telegramChatId})`
                      : '수신 꺼짐'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 pl-5">
                  <input
                    type="password"
                    value={testBotToken}
                    onChange={(e) => setTestBotToken(e.target.value)}
                    placeholder={
                      integrationStatus.telegramTokenConfigured
                        ? '서버 환경변수 봇 토큰 사용 중 (다른 봇 토큰으로 테스트할 때만 입력)'
                        : '1회 테스트용 Bot Token 입력 (저장 안 됨 · 상시 발송은 환경변수 설정 필요)'
                    }
                    aria-label="1회 테스트용 텔레그램 Bot Token"
                    className="flex-1 min-w-[220px] px-2.5 py-1 border border-slate-200 rounded text-xs font-mono bg-slate-50"
                  />
                </div>

                {discoverInfo && (
                  <div className="p-2.5 rounded-md border border-slate-200 bg-slate-50 text-xs space-y-1.5">
                    {!discoverInfo.ok ? (
                      <p className="text-rose-700 font-medium">{discoverInfo.reason}</p>
                    ) : discoverInfo.chats.length === 0 ? (
                      <p className="text-amber-800">
                        연결된 봇(<strong>@{discoverInfo.botUsername}</strong>)은 확인되었으나 대화 기록이 없습니다. 텔레그램에서 <strong>@{discoverInfo.botUsername}</strong> 에게 <strong>/start</strong> 또는 아무 메시지를 1회 보낸 뒤 다시 <strong>Chat ID 자동 조회</strong>를 누르세요.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        <p className="text-slate-700 font-medium">
                          봇 @{discoverInfo.botUsername}에서 찾은 채팅방 (클릭하면 자동 입력):
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {discoverInfo.chats.map((c) => (
                            <button
                              key={c.chatId}
                              type="button"
                              onClick={() =>
                                handleSave({
                                  alertChannels: {
                                    ...settings.alertChannels,
                                    telegram: true,
                                    telegramChatId: c.chatId,
                                  },
                                })
                              }
                              className="px-2.5 py-1 rounded bg-white border border-blue-300 text-blue-800 hover:bg-blue-50 font-mono text-[11px]"
                            >
                              {c.label} ({c.chatId})
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {telegramTestResult && (
                  <div
                    className={`p-3 rounded-md border text-xs space-y-2 ${
                      telegramTestResult.sent
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : 'bg-amber-50 border-amber-200 text-amber-900'
                    }`}
                  >
                    <div className="font-semibold">
                      {telegramTestResult.sent
                        ? `텔레그램 발송 성공 (Chat ID: ${telegramTestResult.chatId})`
                        : `실제 발송 보류: ${telegramTestResult.reason}`}
                    </div>
                    {!telegramTestResult.sent && (
                      <p className="text-[11px] opacity-90">
                        연동 순서: 텔레그램에서 @BotFather로 봇 생성 후 Bot Token을 발급받고, 생성한 봇에게 아무 메시지나 1회 보낸 뒤 Chat ID를 입력해 테스트하세요.
                      </p>
                    )}
                    <pre className="p-2.5 rounded bg-white/80 border border-black/10 text-[11px] font-mono whitespace-pre-wrap text-slate-800">
                      {telegramTestResult.previewText}
                    </pre>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Designated Watchlist Routes Quick Manager */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              지정 관심 노선 관리 ({watchlist.length} / {settings.watchlistMaxCount}개)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              자동으로 선택된 기준이 아니라 사용자가 직접 지정한 노선만 집중 추적합니다. 원하는 출발·도착 공항 조합을 추가하거나 제거할 수 있습니다.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {watchlist.length === 0 ? (
            <span className="text-xs text-slate-400">등록된 관심 노선이 없습니다. 아래에서 추가하세요.</span>
          ) : (
            watchlist.map((w) => {
              const city = cities.find((c) => c.code === w.cityCode);
              return (
                <div
                  key={w.id}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md border border-slate-200 bg-slate-50 text-xs"
                >
                  <span className="font-semibold text-slate-900">
                    {w.departureAirport} → {city?.nameKo ?? w.cityCode} ({city?.airportCode ?? w.cityCode})
                  </span>
                  <span className="text-slate-500 font-mono tabular-nums">
                    {w.tripType === 'roundtrip' ? '왕복' : '편도'} · {formatKrw(w.targetPriceKrw)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onDeleteWatchlist(w.id)}
                    className="text-slate-400 hover:text-rose-600 font-bold"
                    aria-label="관심 노선 제거"
                  >
                    ×
                  </button>
                </div>
              );
            })
          )}
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setWlError(null);
            const city = cities.find((c) => c.code === effectiveWlCityCode);
            if (!city) return;
            setWlAdding(true);
            try {
              await onAddWatchlist({
                departureAirport: wlDepAirport,
                cityCode: city.code,
                countryCode: city.countryCode,
                tripType: wlTripType,
                includeBaggage: settings.requireCheckedBaggage,
                targetPriceKrw: Math.max(30000, Number(wlTargetPrice) || 200000),
              });
            } catch (err) {
              setWlError(err instanceof Error ? err.message : '등록 실패');
            } finally {
              setWlAdding(false);
            }
          }}
          className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 text-xs"
        >
          <select
            value={wlDepAirport}
            onChange={(e) => setWlDepAirport(e.target.value as DepartureAirportCode)}
            className="px-2.5 py-1.5 border border-slate-200 rounded-md bg-white"
            aria-label="관심 노선 출발 공항"
          >
            <option value="ICN">인천 (ICN)</option>
            <option value="GMP">김포 (GMP)</option>
            <option value="CJJ">청주 (CJJ)</option>
            <option value="PUS">김해 (PUS)</option>
          </select>
          <span className="text-slate-400">→</span>
          <select
            value={effectiveWlCityCode}
            onChange={(e) => setWlCityCode(e.target.value)}
            className="px-2.5 py-1.5 border border-slate-200 rounded-md bg-white"
            aria-label="관심 노선 도착 공항"
          >
            {activeCitiesForWatchlist.map((c) => {
              const countryName = countries.find((ct) => ct.code === c.countryCode)?.nameKo ?? c.countryCode;
              return (
                <option key={c.code} value={c.code}>
                  {countryName} · {c.nameKo} ({c.airportCode})
                </option>
              );
            })}
          </select>
          <select
            value={wlTripType}
            onChange={(e) => setWlTripType(e.target.value as TripType)}
            className="px-2.5 py-1.5 border border-slate-200 rounded-md bg-white"
            aria-label="여정 구분"
          >
            <option value="roundtrip">왕복</option>
            <option value="oneway">편도</option>
          </select>
          <input
            type="number"
            step={10000}
            min={30000}
            value={wlTargetPrice}
            onChange={(e) => setWlTargetPrice(e.target.value)}
            placeholder="목표가(원)"
            className="w-28 px-2.5 py-1.5 border border-slate-200 rounded-md font-mono tabular-nums"
          />
          <button
            type="submit"
            disabled={wlAdding || !effectiveWlCityCode}
            className="px-3 py-1.5 font-medium bg-blue-700 text-white rounded-md hover:bg-blue-800 inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{wlAdding ? '추가 중...' : '노선 추가'}</span>
          </button>
          {watchlist.length >= settings.watchlistMaxCount && settings.watchlistMaxCount < 50 && (
            <button
              type="button"
              disabled={wlAdding}
              onClick={async () => {
                setWlError(null);
                const city = cities.find((c) => c.code === effectiveWlCityCode);
                if (!city) return;
                setWlAdding(true);
                try {
                  const nextMax = Math.min(50, Math.max(settings.watchlistMaxCount + 5, watchlist.length + 1));
                  await handleSave({ watchlistMaxCount: nextMax });
                  await onAddWatchlist({
                    departureAirport: wlDepAirport,
                    cityCode: city.code,
                    countryCode: city.countryCode,
                    tripType: wlTripType,
                    includeBaggage: settings.requireCheckedBaggage,
                    targetPriceKrw: Math.max(30000, Number(wlTargetPrice) || 200000),
                  });
                } catch (err) {
                  setWlError(err instanceof Error ? err.message : '등록 실패');
                } finally {
                  setWlAdding(false);
                }
              }}
              className="px-3 py-1.5 font-medium bg-blue-50 text-blue-800 border border-blue-300 rounded-md hover:bg-blue-100 whitespace-nowrap disabled:opacity-50"
            >
              한도 늘리고 추가
            </button>
          )}
          {wlError && <span className="text-rose-700 font-medium">{wlError}</span>}
        </form>
      </section>

      {/* Countries & Airlines Registry */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">탐색 대상 및 제외 국가 관리</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              제외한 국가는 대시보드, 전체 탐색, 달력, 지도 및 자동 알림 스캔에서 모두 제외되며 새로고침 및 업데이트 후에도 유지됩니다.
            </p>
          </div>

          {/* Excluded Countries Quick Input */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-2">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const raw = excludeCountryInput.trim();
                if (!raw) return;
                const tokens = raw
                  .split(',')
                  .map((t) => t.trim().toLowerCase())
                  .filter(Boolean);
                const next = new Set(Array.from(excludedCountrySet));
                for (const t of tokens) {
                  const match = countries.find(
                    (c) =>
                      c.nameKo.toLowerCase() === t ||
                      c.code.toLowerCase() === t ||
                      c.nameKo.toLowerCase().includes(t)
                  );
                  if (match) next.add(match.code.toUpperCase());
                }
                setExcludeCountryInput('');
                await handleSave({ excludedCountryCodes: Array.from(next) });
              }}
              className="flex flex-wrap items-center gap-2"
            >
              <input
                name="excludeCountryInput"
                type="text"
                value={excludeCountryInput}
                onChange={(e) => setExcludeCountryInput(e.target.value)}
                placeholder="제외할 국가명 또는 코드 입력 (예: 중국, 홍콩)"
                className="flex-1 min-w-[200px] px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
              />
              <button
                type="submit"
                disabled={!excludeCountryInput.trim()}
                className="px-3 py-1.5 text-xs font-medium bg-rose-700 text-white rounded-md hover:bg-rose-800 whitespace-nowrap disabled:opacity-40"
              >
                제외 추가
              </button>
            </form>

            {excludeSuggestions.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {excludeSuggestions.slice(0, 4).map((c) => (
                  <button
                    key={`set-sug-${c.code}`}
                    type="button"
                    onClick={async () => {
                      const next = new Set(Array.from(excludedCountrySet));
                      next.add(c.code.toUpperCase());
                      setExcludeCountryInput('');
                      await handleSave({ excludedCountryCodes: Array.from(next) });
                    }}
                    className="px-2 py-1 text-xs rounded-md bg-blue-50 text-blue-800 border border-blue-200 hover:bg-blue-100 whitespace-nowrap"
                  >
                    {c.nameKo} ({c.code}) 제외 +
                  </button>
                ))}
              </div>
            )}

            {excludedCountrySet.size > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-xs text-slate-500">제외됨:</span>
                {Array.from(excludedCountrySet).map((code) => {
                  const c = countries.find((item) => item.code.toUpperCase() === code);
                  return (
                    <button
                      key={`set-excl-${code}`}
                      type="button"
                      onClick={() => onToggleCountry(code, true)}
                      className="px-2.5 py-1 text-xs font-medium rounded-md bg-rose-50 text-rose-800 border border-rose-200 hover:bg-rose-100"
                    >
                      {c ? `${c.nameKo} (${code})` : code} ×
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {countries.map((c) => {
              const isExcluded = excludedCountrySet.has(c.code.toUpperCase());
              const active = c.isActive && !isExcluded;
              return (
                <button
                  key={c.code}
                  type="button"
                  onClick={() => onToggleCountry(c.code, !active)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-rose-50 text-rose-700 border-rose-200 line-through'
                  }`}
                >
                  {c.nameKo} ({c.code}){!active ? ' · 제외됨' : ''}
                </button>
              );
            })}
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newCountryCode.trim() || !newCountryName.trim()) return;
              await onAddCountry({
                code: newCountryCode.trim(),
                nameKo: newCountryName.trim(),
                region: '기타 직항 운항 국가',
              });
              setNewCountryCode('');
              setNewCountryName('');
            }}
            className="flex gap-2 pt-2"
          >
            <input
              type="text"
              value={newCountryCode}
              onChange={(e) => setNewCountryCode(e.target.value)}
              placeholder="국가코드 (예: ID)"
              className="w-28 px-2.5 py-1.5 text-xs border border-slate-200 rounded-md font-mono uppercase"
            />
            <input
              type="text"
              value={newCountryName}
              onChange={(e) => setNewCountryName(e.target.value)}
              placeholder="국가명 (예: 인도네시아)"
              className="flex-1 px-2.5 py-1.5 text-xs border border-slate-200 rounded-md"
            />
            <button
              type="submit"
              className="px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-md inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              추가
            </button>
          </form>
        </section>

        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900">모니터링 항공사 관리</h3>
          <div className="flex flex-wrap gap-2">
            {airlines.map((a) => (
              <button
                key={a.code}
                onClick={() => onToggleAirline(a.code, !a.isMonitored)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                  a.isMonitored
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-400 border-slate-200 line-through'
                }`}
              >
                {a.nameKo} ({a.code})
              </button>
            ))}
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newAirlineCode.trim() || !newAirlineName.trim()) return;
              await onAddAirline({
                code: newAirlineCode.trim(),
                nameKo: newAirlineName.trim(),
                type: 'LCC',
                officialUrl: 'https://www.koreanair.com',
              });
              setNewAirlineCode('');
              setNewAirlineName('');
            }}
            className="flex gap-2 pt-2"
          >
            <input
              type="text"
              value={newAirlineCode}
              onChange={(e) => setNewAirlineCode(e.target.value)}
              placeholder="코드 (예: YP)"
              className="w-28 px-2.5 py-1.5 text-xs border border-slate-200 rounded-md font-mono uppercase"
            />
            <input
              type="text"
              value={newAirlineName}
              onChange={(e) => setNewAirlineName(e.target.value)}
              placeholder="항공사명 (예: 에어프레미아)"
              className="flex-1 px-2.5 py-1.5 text-xs border border-slate-200 rounded-md"
            />
            <button
              type="submit"
              className="px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-md inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              추가
            </button>
          </form>
        </section>
      </div>

      {/* Notification History (Section 11-3 format) */}
      <section
        id="notification-history"
        className={`bg-white border rounded-lg overflow-hidden scroll-mt-20 transition-all duration-300 ${
          highlightHistory
            ? 'border-blue-400 ring-2 ring-blue-500/30'
            : 'border-slate-200'
        }`}
      >
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
              <Bell className="w-4 h-4 text-blue-700" />
              <span>목표 가격 및 특가 알림 발송 이력 (중복 알림 방지 적용)</span>
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              동일 노선 · 출발일 · 귀국일 조합에서 이전 발송가 이하 재발송을 차단하며, 기존보다 더 저렴한 가격이 새로 포착된 경우에만 재알림합니다.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => onRunScan('집중 추적')}
              className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 hover:bg-slate-50 inline-flex items-center gap-1"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>지금 관심 노선 점검</span>
            </button>
            <button
              onClick={onMarkAllRead}
              className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 hover:bg-slate-50"
            >
              모두 읽음 처리
            </button>
          </div>
        </div>

        <div className="divide-y divide-slate-100">
          {notifications.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 space-y-1">
              <p className="font-medium text-slate-700">실시간 조건을 충족한 특가 알림이 아직 없습니다.</p>
              <p>
                목표 가격에 도달하거나 Google Flights 실시간 검증을 통과한 S급·A급 특가가 감지되면 이곳과 텔레그램으로 발송됩니다.
              </p>
            </div>
          ) : (
            notifications.map((n) => {
            const retArrDate = n.returnArrivalDate ?? n.returnDate;
            const tripDays = retArrDate
              ? getTripDurationDays({
                  tripType: 'roundtrip',
                  departureDate: n.departureDate,
                  returnDate: n.returnDate,
                  returnArrivalDate: n.returnArrivalDate,
                })
              : null;
            const outboundDayShift = n.arrivalDate
              ? diffDaysKst(n.departureDate, n.arrivalDate)
              : 0;
            const returnDayCrossed =
              Boolean(n.returnDepartureDate && retArrDate) &&
              n.returnDepartureDate !== retArrDate;
            return (
              <div key={n.id} className="p-5 flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-900">{n.title}</span>
                    <DealGradeTag grade={n.dealGrade} discountRate={n.discountRate} />
                    {!n.isRead && <span className="text-blue-700 font-semibold">새 알림</span>}
                  </div>
                  <p className="text-sm font-semibold text-slate-900">
                    {n.routeLabel}
                    {retArrDate && tripDays !== null && (
                      <span className="ml-1.5 text-xs font-semibold text-blue-700 tabular-nums">
                        ({tripDays}일)
                      </span>
                    )}
                  </p>
                  <p className="text-slate-600 font-mono tabular-nums">
                    출발일: {n.departureDate}
                    {n.departureTime ? ` ${n.departureTime} 출발` : ''}
                    {n.arrivalTime
                      ? ` (${n.arrivalTime} 도착${
                          outboundDayShift !== 0
                            ? ` ${outboundDayShift > 0 ? `+${outboundDayShift}` : outboundDayShift}일`
                            : ''
                        })`
                      : ''}
                    {retArrDate ? (
                      <> ~ 귀국: {retArrDate}</>
                    ) : (
                      ' (편도)'
                    )}{' '}
                    · {n.airlineName} (직항)
                  </p>
                  {retArrDate && (
                    <p className="text-xs text-slate-600 font-mono tabular-nums">
                      귀국편:{' '}
                      {n.returnDepartureTime ? (
                        returnDayCrossed && n.returnDepartureDate ? (
                          `현지 ${n.returnDepartureDate} ${n.returnDepartureTime} 출발 → 한국 ${retArrDate} ${n.returnArrivalTime ?? ''} 도착`
                        ) : (
                          `${n.returnDepartureDate ?? retArrDate} 현지 ${n.returnDepartureTime} 출발 → 한국 ${n.returnArrivalTime ?? ''} 도착`
                        )
                      ) : (
                        `${retArrDate} 한국 도착 (비행 시간 미확인)`
                      )}
                    </p>
                  )}
                  <p className="text-slate-600 tabular-nums">
                    현재 가격: <strong className="text-slate-900">{formatKrw(n.currentPrice)}</strong> · 평소 가격:{' '}
                    {formatKrw(n.baselinePrice)}
                    {n.baselinePrice > 0 && n.currentPrice >= n.baselinePrice && (
                      <span className="text-amber-700 ml-1">
                        (기준가 대비 +{(((n.currentPrice - n.baselinePrice) / n.baselinePrice) * 100).toFixed(1)}%)
                      </span>
                    )}{' '}
                    · 수하물: {n.baggageText} · 신뢰도: {n.reliability}
                  </p>
                  <p className="text-slate-400">
                    수단: {n.channel} · 사유: {n.reason} · 확인 시간: {n.checkedTimeKst} KST
                  </p>
                </div>
                <a
                  href={n.bookingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-md hover:bg-slate-50 text-blue-700 shrink-0"
                >
                  <span>{getBookingSourceMeta(n.bookingUrl, undefined, n.isTestData).ctaLabel}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            );
          })
          )}
        </div>
      </section>

      {/* Search Execution Logs (Section 14-15) */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">검색 실행 및 오류 기록 (SearchLogs)</h3>
          <button
            onClick={onResetSeed}
            className="text-xs text-slate-500 hover:text-slate-900 underline"
          >
            데이터 초기화 (빈 상태)
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                <th className="py-2.5 px-4">실행 시간 (KST)</th>
                <th className="py-2.5 px-3">검색 모드</th>
                <th className="py-2.5 px-3">데이터 출처</th>
                <th className="py-2.5 px-3 text-right">탐색 노선</th>
                <th className="py-2.5 px-3 text-right">수집 항공편</th>
                <th className="py-2.5 px-3 text-right">소요시간</th>
                <th className="py-2.5 px-4">상태</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {searchLogs.map((log) => (
                <tr key={log.id}>
                  <td className="py-2.5 px-4 font-mono tabular-nums text-slate-700">{log.executedAtKst}</td>
                  <td className="py-2.5 px-3 font-medium text-slate-900">{log.mode}</td>
                  <td className="py-2.5 px-3 text-slate-600">{log.source}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{log.routesScanned}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{log.offersFound}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{log.durationMs}ms</td>
                  <td className="py-2.5 px-4">
                    <span
                      className={`font-medium ${
                        log.status === '성공'
                          ? 'text-emerald-700'
                          : log.status === '실패'
                          ? 'text-rose-700'
                          : 'text-amber-700'
                      }`}
                    >
                      {log.status}
                    </span>
                    {log.errorMessage && (
                      <span className="block text-[11px] text-rose-600">{log.errorMessage}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
