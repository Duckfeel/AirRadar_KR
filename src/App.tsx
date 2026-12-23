import {
  ArrowRight,
  Bell,
  Bookmark,
  Calendar,
  Compass,
  CreditCard as CardIcon,
  FileCheck2,
  LayoutDashboard,
  Map as MapIcon,
  Menu,
  RefreshCw,
  Settings as SettingsIcon,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarView } from './components/CalendarView';
import { CardsPromoView } from './components/CardsPromoView';
import { DashboardView } from './components/DashboardView';
import { ExplorerFilterState, ExplorerView } from './components/ExplorerView';
import { FeasibilityView } from './components/FeasibilityView';
import { FlightDetailModal } from './components/FlightDetailModal';
import { DealGradeTag } from './components/GradeBadge';
import { MapView } from './components/MapView';
import { SettingsView, TelegramTestResult } from './components/SettingsView';
import { WatchlistView } from './components/WatchlistView';
import {
  BootstrapPayload,
  CreditCard,
  CustomRadarRule,
  DepartureAirportCode,
  EnrichedFlightOffer,
  TripType,
  UserSettings,
  VerifyFlightResponse,
  WatchlistItem,
} from './types/flight';
import {
  buildUnexpectedRecommendations,
  enrichFlights,
  formatKrw,
  getFlightScheduleDisplay,
  getRadarEffectivePrice,
  getTripDurationDays,
} from './utils/flightCalc';

type NavTab =
  | 'dashboard'
  | 'explorer'
  | 'calendar'
  | 'map'
  | 'watchlist'
  | 'cards'
  | 'feasibility'
  | 'settings';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: '메인 대시보드', icon: LayoutDashboard },
  { id: 'explorer', label: '전체 특가 탐색', icon: Compass },
  { id: 'calendar', label: '최저가 달력', icon: Calendar },
  { id: 'map', label: '특가 지도', icon: MapIcon },
  { id: 'watchlist', label: '관심 노선 추적', icon: Bookmark },
  { id: 'cards', label: '카드 할인·프로모션', icon: CardIcon },
  { id: 'feasibility', label: '타당성 분석 보고서', icon: FileCheck2 },
  { id: 'settings', label: '설정 및 알림 관리', icon: SettingsIcon },
];

const EXCLUDED_COUNTRIES_STORAGE_KEY = 'airradar_kr_excluded_countries_v1';
const ALERT_CHANNELS_STORAGE_KEY = 'airradar_kr_alert_channels_v1';
const WATCHLIST_STORAGE_KEY = 'airradar_kr_watchlist_v1';
const WATCHLIST_MAX_STORAGE_KEY = 'airradar_kr_watchlist_max_v1';
const CORE_SETTINGS_STORAGE_KEY = 'airradar_kr_core_settings_v1';
const CUSTOM_RADARS_STORAGE_KEY = 'airradar_kr_custom_radars_v1';
const SEED_RADAR_IDS = new Set([
  'radar-seed-cjj-osa-fixed',
  'radar-seed-jp-weekend-cond',
]);

interface StoredRadarsState {
  customized: boolean;
  items: CustomRadarRule[];
}

function readStoredRadars(): StoredRadarsState | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(CUSTOM_RADARS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredRadarsState>;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.items)) return null;
    const cleaned = parsed.items
      .filter((r) => !SEED_RADAR_IDS.has(r.id))
      .map((r) => ({
        ...r,
        priceHistory: Array.isArray(r.priceHistory)
          ? r.priceHistory.filter(
              (pt) => pt.source !== '초기 시드' && pt.source !== '추적 기록'
            )
          : [],
      }));
    if (cleaned.length !== parsed.items.length) {
      window.localStorage.setItem(
        CUSTOM_RADARS_STORAGE_KEY,
        JSON.stringify({ customized: Boolean(parsed.customized), items: cleaned })
      );
    }
    return {
      customized: Boolean(parsed.customized),
      items: cleaned,
    };
  } catch {
    return null;
  }
}

function writeStoredRadars(items: CustomRadarRule[], customized = true): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(CUSTOM_RADARS_STORAGE_KEY, JSON.stringify({ customized, items }));
  } catch {
    // Ignore storage errors
  }
}

function clearStoredRadars(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(CUSTOM_RADARS_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

interface StoredCoreSettings {
  searchWindowDays?: 30 | 60 | 90 | 180;
  selectedAirports?: DepartureAirportCode[];
  minDaysUntilDeparture?: number;
  maxTicketPriceKrw?: number;
  maxOnewayPriceKrw?: number;
  requireCheckedBaggage?: boolean;
  defaultTripType?: TripType;
  scanSchedules?: UserSettings['scanSchedules'];
}

function readStoredCoreSettings(): StoredCoreSettings | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(CORE_SETTINGS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredCoreSettings;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeStoredCoreSettings(patch: StoredCoreSettings): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const existing = readStoredCoreSettings() ?? {};
    window.localStorage.setItem(
      CORE_SETTINGS_STORAGE_KEY,
      JSON.stringify({ ...existing, ...patch })
    );
  } catch {
    // Ignore storage errors
  }
}

function clearStoredCoreSettings(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(CORE_SETTINGS_STORAGE_KEY);
  } catch {
    // Ignore
  }
}
const SEED_WATCHLIST_IDS = new Set([
  'wl-icn-tyo',
  'wl-cjj-osa',
  'wl-cjj-fuk',
  'wl-icn-tpe',
  'wl-icn-osa',
]);

interface StoredWatchlistState {
  customized: boolean;
  items: WatchlistItem[];
}

function readStoredWatchlist(): StoredWatchlistState | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(WATCHLIST_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredWatchlistState>;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.items)) return null;
    const cleaned = parsed.items.filter((w) => !SEED_WATCHLIST_IDS.has(w.id));
    if (cleaned.length !== parsed.items.length) {
      window.localStorage.setItem(
        WATCHLIST_STORAGE_KEY,
        JSON.stringify({ customized: Boolean(parsed.customized), items: cleaned })
      );
    }
    return {
      customized: Boolean(parsed.customized),
      items: cleaned,
    };
  } catch {
    return null;
  }
}

function writeStoredWatchlist(items: WatchlistItem[], customized = true): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify({ customized, items }));
  } catch {
    // Ignore storage errors
  }
}

function clearStoredWatchlist(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(WATCHLIST_STORAGE_KEY);
    window.localStorage.removeItem(WATCHLIST_MAX_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

function readStoredWatchlistMax(): number | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(WATCHLIST_MAX_STORAGE_KEY);
    if (!raw) return null;
    const val = Number(raw);
    if (!Number.isFinite(val) || val < 1 || val > 50) return null;
    return Math.round(val);
  } catch {
    return null;
  }
}

function writeStoredWatchlistMax(maxCount: number): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const clamped = Math.min(50, Math.max(1, Math.round(maxCount)));
    window.localStorage.setItem(WATCHLIST_MAX_STORAGE_KEY, String(clamped));
  } catch {
    // Ignore
  }
}

function readStoredAlertChannels(): UserSettings['alertChannels'] | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(ALERT_CHANNELS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<UserSettings['alertChannels']>;
    if (!parsed || typeof parsed !== 'object') return null;
    const rawId = typeof parsed.telegramChatId === 'string' ? parsed.telegramChatId.trim() : '';
    const validId = /^-?\d+$/.test(rawId) ? rawId : '';
    return {
      webBrowser: parsed.webBrowser ?? true,
      email: parsed.email ?? false,
      emailAddress: typeof parsed.emailAddress === 'string' ? parsed.emailAddress : '',
      telegram: parsed.telegram ?? true,
      telegramChatId: validId,
      autoAlertGrades: Array.isArray(parsed.autoAlertGrades)
        ? parsed.autoAlertGrades
        : ['S급', 'A급'],
    };
  } catch {
    return null;
  }
}

function writeStoredAlertChannels(channels: UserSettings['alertChannels']): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(ALERT_CHANNELS_STORAGE_KEY, JSON.stringify(channels));
  } catch {
    // Ignore storage quota errors
  }
}

function clearStoredAlertChannels(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(ALERT_CHANNELS_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

function readStoredExcludedCountries(): string[] | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(EXCLUDED_COUNTRIES_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return null;
    return Array.from(
      new Set(parsed.map((c) => String(c).trim().toUpperCase()).filter(Boolean))
    );
  } catch {
    return null;
  }
}

function writeStoredExcludedCountries(codes: string[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const normalized = Array.from(
      new Set(codes.map((c) => c.trim().toUpperCase()).filter(Boolean))
    );
    window.localStorage.setItem(EXCLUDED_COUNTRIES_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function clearStoredExcludedCountries(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(EXCLUDED_COUNTRIES_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export default function App() {
  const [data, setData] = useState<BootstrapPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [notifMenuOpen, setNotifMenuOpen] = useState<boolean>(false);
  const [settingsFocusSection, setSettingsFocusSection] = useState<'notification-history' | null>(null);
  const notifMenuRef = useRef<HTMLDivElement>(null);
  const [selectedFlight, setSelectedFlight] = useState<EnrichedFlightOffer | null>(null);
  const [scanning, setScanning] = useState<boolean>(false);
  const [promoScanning, setPromoScanning] = useState<boolean>(false);
  const [lccScanning, setLccScanning] = useState<boolean>(false);
  const [bannerNotice, setBannerNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!notifMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (notifMenuRef.current && !notifMenuRef.current.contains(event.target as Node)) {
        setNotifMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setNotifMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [notifMenuOpen]);

  const openNotificationHistory = useCallback(() => {
    setNotifMenuOpen(false);
    setActiveTab('settings');
    setSettingsFocusSection('notification-history');
  }, []);

  const handleSettingsFocusHandled = useCallback(() => {
    setSettingsFocusSection(null);
  }, []);

  const [explorerFilters, setExplorerFilters] = useState<ExplorerFilterState>({
    mode: 'explore',
    airports: [],
    countryCode: 'ALL',
    cityCode: 'ALL',
    tripType: 'roundtrip',
    baggageFilter: 'all',
    gradeFilter: 'ALL',
    airlineCode: 'ALL',
    maxPrice: 500000,
    windowDays: 60,
    tripDurationPreset: 'ALL',
    tripDays: 'ALL',
    tripDaysPlusOne: false,
    weekdayCombo: 'ALL',
    verifiedOnly: false,
    cardAssociatedOnly: false,
    primeTimeOnly: false,
    maxLeaveDays: 'ALL',
    sortBy: 'listed',
    query: '',
  });
  const initializedFromSettings = useRef<boolean>(false);

  const fetchBootstrap = useCallback(
    async (syncWatchlistToStorage = false, syncRadarsToStorage = false) => {
    try {
      setError(null);
      const res = await fetch('/api/bootstrap');
      if (!res.ok) throw new Error('서버 데이터를 불러오지 못했습니다.');
      const payload = (await res.json()) as BootstrapPayload;

      // Sync excluded countries between server state and persistent browser localStorage
      // so exclusions survive both page refreshes and app/container updates.
      const serverExcluded = Array.from(
        new Set([
          ...(payload.settings.excludedCountryCodes ?? []).map((c) => c.toUpperCase()),
          ...payload.countries.filter((c) => !c.isActive).map((c) => c.code.toUpperCase()),
        ])
      );
      const storedExcluded = readStoredExcludedCountries();

      let effectivePayload = payload;
      if (
        storedExcluded !== null &&
        storedExcluded.length > 0 &&
        serverExcluded.length === 0
      ) {
        const storedSet = new Set(storedExcluded);
        effectivePayload = {
          ...payload,
          settings: {
            ...payload.settings,
            excludedCountryCodes: storedExcluded,
          },
          countries: payload.countries.map((c) => ({
            ...c,
            isActive: !storedSet.has(c.code.toUpperCase()),
          })),
        };
        // Await re-sync of restored exclusions back to server state so scans & reloads stay consistent
        await fetch('/api/settings', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ excludedCountryCodes: storedExcluded }),
        }).catch(() => null);
      } else {
        const syncedSet = new Set(serverExcluded);
        effectivePayload = {
          ...payload,
          settings: {
            ...payload.settings,
            excludedCountryCodes: serverExcluded,
          },
          countries: payload.countries.map((c) => ({
            ...c,
            isActive: !syncedSet.has(c.code.toUpperCase()),
          })),
        };
        if (storedExcluded === null || serverExcluded.length > 0) {
          writeStoredExcludedCountries(serverExcluded);
        }
      }

      // Sync alertChannels (Telegram toggle, Chat ID, autoAlertGrades) with localStorage
      const storedAlert = readStoredAlertChannels();
      if (storedAlert !== null) {
        const needsRestore =
          (storedAlert.telegramChatId && !effectivePayload.settings.alertChannels.telegramChatId) ||
          (storedAlert.telegram && !effectivePayload.settings.alertChannels.telegram);
        if (needsRestore) {
          const restoredChannels = {
            ...effectivePayload.settings.alertChannels,
            ...storedAlert,
            telegramChatId:
              storedAlert.telegramChatId || effectivePayload.settings.alertChannels.telegramChatId,
          };
          effectivePayload = {
            ...effectivePayload,
            settings: {
              ...effectivePayload.settings,
              alertChannels: restoredChannels,
            },
          };
          await fetch('/api/settings', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ alertChannels: restoredChannels }),
          }).catch(() => null);
        } else {
          writeStoredAlertChannels(effectivePayload.settings.alertChannels);
        }
      } else {
        writeStoredAlertChannels(effectivePayload.settings.alertChannels);
      }

      // Sync watchlistMaxCount & customized watchlist with localStorage
      if (syncWatchlistToStorage) {
        writeStoredWatchlistMax(effectivePayload.settings.watchlistMaxCount);
        writeStoredWatchlist(effectivePayload.watchlist, true);
      } else {
        const storedMax = readStoredWatchlistMax();
        const storedWl = readStoredWatchlist();
        const serverLooksLikeSeedOnly =
          effectivePayload.watchlist.length > 0 &&
          effectivePayload.watchlist.every((w) => SEED_WATCHLIST_IDS.has(w.id));
        const fingerprint = (list: WatchlistItem[]) =>
          JSON.stringify(list.map((i) => `${i.id}:${i.targetPriceKrw}:${i.includeBaggage}`));

        if (
          storedWl?.customized &&
          serverLooksLikeSeedOnly &&
          fingerprint(storedWl.items) !== fingerprint(effectivePayload.watchlist)
        ) {
          const restoredMax = Math.min(
            50,
            Math.max(
              effectivePayload.settings.watchlistMaxCount,
              storedMax ?? 0,
              storedWl.items.length
            )
          );
          effectivePayload = {
            ...effectivePayload,
            watchlist: storedWl.items,
            settings: {
              ...effectivePayload.settings,
              watchlistMaxCount: restoredMax,
            },
          };
          await fetch('/api/watchlist', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              items: storedWl.items,
              watchlistMaxCount: restoredMax,
            }),
          }).catch(() => null);
          writeStoredWatchlistMax(restoredMax);
        } else {
          // Backfill localStorage when server already holds user-customized (non-seed) routes
          if (!serverLooksLikeSeedOnly) {
            writeStoredWatchlist(effectivePayload.watchlist, true);
          }
          if (
            storedMax !== null &&
            storedMax !== effectivePayload.settings.watchlistMaxCount &&
            effectivePayload.settings.watchlistMaxCount === 5
          ) {
            effectivePayload = {
              ...effectivePayload,
              settings: {
                ...effectivePayload.settings,
                watchlistMaxCount: storedMax,
              },
            };
            await fetch('/api/settings', {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ watchlistMaxCount: storedMax }),
            }).catch(() => null);
          } else {
            writeStoredWatchlistMax(effectivePayload.settings.watchlistMaxCount);
          }
        }
      }

      // Sync core search settings (searchWindowDays, airports, budget, schedules) from localStorage
      // when container/server rebuilds reset airradar-state.json back to seed defaults
      const storedCore = readStoredCoreSettings();
      if (storedCore) {
        const restorePatch: Partial<UserSettings> = {};
        const s = effectivePayload.settings;
        if (
          (storedCore.searchWindowDays === 30 ||
            storedCore.searchWindowDays === 60 ||
            storedCore.searchWindowDays === 90 ||
            storedCore.searchWindowDays === 180) &&
          s.searchWindowDays === 60 &&
          storedCore.searchWindowDays !== 60
        ) {
          restorePatch.searchWindowDays = storedCore.searchWindowDays;
        }
        if (
          Array.isArray(storedCore.selectedAirports) &&
          storedCore.selectedAirports.length > 0 &&
          JSON.stringify(s.selectedAirports) === JSON.stringify(['ICN', 'GMP', 'CJJ', 'PUS']) &&
          JSON.stringify(storedCore.selectedAirports) !== JSON.stringify(['ICN', 'GMP', 'CJJ']) &&
          JSON.stringify(storedCore.selectedAirports) !== JSON.stringify(s.selectedAirports)
        ) {
          restorePatch.selectedAirports = storedCore.selectedAirports;
        }
        if (
          typeof storedCore.minDaysUntilDeparture === 'number' &&
          storedCore.minDaysUntilDeparture >= 10 &&
          s.minDaysUntilDeparture === 10 &&
          storedCore.minDaysUntilDeparture !== 10
        ) {
          restorePatch.minDaysUntilDeparture = storedCore.minDaysUntilDeparture;
        }
        if (
          typeof storedCore.maxTicketPriceKrw === 'number' &&
          storedCore.maxTicketPriceKrw >= 50000 &&
          s.maxTicketPriceKrw === 500000 &&
          storedCore.maxTicketPriceKrw !== 500000
        ) {
          restorePatch.maxTicketPriceKrw = storedCore.maxTicketPriceKrw;
        }
        if (
          typeof storedCore.maxOnewayPriceKrw === 'number' &&
          storedCore.maxOnewayPriceKrw >= 30000 &&
          s.maxOnewayPriceKrw === 250000 &&
          storedCore.maxOnewayPriceKrw !== 250000
        ) {
          restorePatch.maxOnewayPriceKrw = storedCore.maxOnewayPriceKrw;
        }
        if (
          typeof storedCore.requireCheckedBaggage === 'boolean' &&
          s.requireCheckedBaggage === false &&
          storedCore.requireCheckedBaggage !== false
        ) {
          restorePatch.requireCheckedBaggage = storedCore.requireCheckedBaggage;
        }
        if (
          (storedCore.defaultTripType === 'roundtrip' || storedCore.defaultTripType === 'oneway') &&
          s.defaultTripType === 'roundtrip' &&
          storedCore.defaultTripType !== 'roundtrip'
        ) {
          restorePatch.defaultTripType = storedCore.defaultTripType;
        }
        if (
          storedCore.scanSchedules &&
          s.scanSchedules.fullExplorePerDay === 2 &&
          s.scanSchedules.watchlistIntervalHours === 2 &&
          s.scanSchedules.promoChecksPerDay === 2 &&
          JSON.stringify(storedCore.scanSchedules) !== JSON.stringify(s.scanSchedules)
        ) {
          restorePatch.scanSchedules = storedCore.scanSchedules;
        }

        if (Object.keys(restorePatch).length > 0) {
          effectivePayload = {
            ...effectivePayload,
            settings: {
              ...effectivePayload.settings,
              ...restorePatch,
            },
          };
          await fetch('/api/settings', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(restorePatch),
          }).catch(() => null);
        }
      } else {
        const s = effectivePayload.settings;
        const initialCore: StoredCoreSettings = {};
        if (s.searchWindowDays !== 60) initialCore.searchWindowDays = s.searchWindowDays;
        if (JSON.stringify(s.selectedAirports) !== JSON.stringify(['ICN', 'GMP', 'CJJ', 'PUS'])) {
          initialCore.selectedAirports = s.selectedAirports;
        }
        if (s.minDaysUntilDeparture !== 10) {
          initialCore.minDaysUntilDeparture = s.minDaysUntilDeparture;
        }
        if (s.maxTicketPriceKrw !== 500000) initialCore.maxTicketPriceKrw = s.maxTicketPriceKrw;
        if (s.maxOnewayPriceKrw !== 250000) initialCore.maxOnewayPriceKrw = s.maxOnewayPriceKrw;
        if (s.requireCheckedBaggage !== false) {
          initialCore.requireCheckedBaggage = s.requireCheckedBaggage;
        }
        if (s.defaultTripType !== 'roundtrip') initialCore.defaultTripType = s.defaultTripType;
        if (Object.keys(initialCore).length > 0) {
          writeStoredCoreSettings(initialCore);
        }
      }

      // Sync customRadars between server and localStorage so rebuilds retain user rules
      const sanitizeSeedPlaceholders = (list: CustomRadarRule[]): CustomRadarRule[] =>
        list
          .filter((r) => !SEED_RADAR_IDS.has(r.id))
          .map((r) => {
            const cleanHist = Array.isArray(r.priceHistory)
              ? r.priceHistory.filter(
                  (pt) => pt.source !== '초기 시드' && pt.source !== '추적 기록'
                )
              : [];
            if (cleanHist.length !== (r.priceHistory?.length ?? 0) && !r.lastMatchedOfferId) {
              return {
                ...r,
                priceHistory: cleanHist,
                lastMatchedPriceKrw: undefined,
                lastMatchedSummary: undefined,
              };
            }
            return { ...r, priceHistory: cleanHist };
          });

      const serverRadars = sanitizeSeedPlaceholders(
        Array.isArray(effectivePayload.customRadars) ? effectivePayload.customRadars : []
      );
      effectivePayload = { ...effectivePayload, customRadars: serverRadars };

      if (syncRadarsToStorage) {
        writeStoredRadars(serverRadars, true);
      } else {
        const storedRadars = readStoredRadars();
        const sanitizedStored = storedRadars ? sanitizeSeedPlaceholders(storedRadars.items) : [];
        if (
          storedRadars?.customized &&
          serverRadars.length === 0 &&
          sanitizedStored.length > 0
        ) {
          effectivePayload = {
            ...effectivePayload,
            customRadars: sanitizedStored,
          };
          await fetch('/api/radars', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ items: sanitizedStored }),
          }).catch(() => null);
        } else {
          writeStoredRadars(serverRadars, true);
        }
      }

      setData(effectivePayload);
      if (!initializedFromSettings.current) {
        initializedFromSettings.current = true;
        setExplorerFilters((prev) => ({
          ...prev,
          tripType: effectivePayload.settings.defaultTripType,
          windowDays: effectivePayload.settings.searchWindowDays,
          maxPrice:
            effectivePayload.settings.defaultTripType === 'oneway'
              ? effectivePayload.settings.maxOnewayPriceKrw
              : effectivePayload.settings.maxTicketPriceKrw,
        }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '네트워크 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchBootstrap();
  }, [fetchBootstrap]);

  const showNotice = (msg: string) => {
    setBannerNotice(msg);
    setTimeout(() => setBannerNotice(null), 4000);
  };

  const excludedSet = useMemo(() => {
    const codes = new Set(
      (data?.settings.excludedCountryCodes ?? []).map((c) => c.toUpperCase())
    );
    for (const c of data?.countries ?? []) {
      if (!c.isActive) codes.add(c.code.toUpperCase());
    }
    return codes;
  }, [data?.settings.excludedCountryCodes, data?.countries]);

  const visibleCountries = useMemo(
    () =>
      data
        ? data.countries.filter((c) => c.isActive && !excludedSet.has(c.code.toUpperCase()))
        : [],
    [data, excludedSet]
  );

  const enrichedOffers = useMemo(() => {
    if (!data) return [];
    const activeCountryCodes = new Set(
      data.countries
        .filter((c) => c.isActive && !excludedSet.has(c.code.toUpperCase()))
        .map((c) => c.code.toUpperCase())
    );
    const cityCountryMap = new Map(
      data.cities.map((c) => [c.code.toUpperCase(), c.countryCode.toUpperCase()])
    );
    const disabledAirlineCodes = new Set(
      data.airlines.filter((a) => !a.isMonitored).map((a) => a.code)
    );
    const usedIds = new Set<string>();
    const validFlights = data.flights
      .filter((f) => {
        const flightCountry = f.countryCode.toUpperCase();
        const cityCountry = cityCountryMap.get(f.arrivalCityCode.toUpperCase()) ?? flightCountry;
        return (
          f.isDirect &&
          f.availabilityStatus !== '가격 확인 불가' &&
          !excludedSet.has(flightCountry) &&
          !excludedSet.has(cityCountry) &&
          activeCountryCodes.has(flightCountry) &&
          activeCountryCodes.has(cityCountry) &&
          !disabledAirlineCodes.has(f.airlineCode) &&
          data.settings.selectedAirports.includes(f.departureAirport)
        );
      })
      .map((f, idx) => {
        if (!usedIds.has(f.id)) {
          usedIds.add(f.id);
          return f;
        }
        const retTag = f.returnArrivalDate ?? f.returnDate ?? 'ow';
        let uniqueId = `${f.id}-${retTag}-${idx}`;
        while (usedIds.has(uniqueId)) {
          uniqueId = `${uniqueId}-${idx}`;
        }
        usedIds.add(uniqueId);
        return { ...f, id: uniqueId };
      });
    return enrichFlights(
      validFlights,
      data.cities,
      data.countries,
      data.airlines,
      data.creditCards,
      data.promotions,
      data.settings.requireCheckedBaggage,
      null,
      data.integrationStatus.todayKst
    );
  }, [data, excludedSet]);

  const unexpectedDeals = useMemo(() => {
    if (!data) return [];
    return buildUnexpectedRecommendations(
      enrichedOffers,
      data.cities,
      'roundtrip',
      Array.from(excludedSet),
      data.settings.minDaysUntilDeparture
    );
  }, [enrichedOffers, data, excludedSet]);

  const unreadCount = useMemo(
    () => (data ? data.notifications.filter((n) => !n.isRead).length : 0),
    [data]
  );

  const handleRunScan = async (
    mode: '전체 탐색' | '집중 추적',
    windowDaysOverride?: 30 | 60 | 90 | 180
  ) => {
    setScanning(true);
    try {
      const res = await fetch('/api/search/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          windowDays: windowDaysOverride ?? explorerFilters.windowDays,
        }),
      });
      if (!res.ok) throw new Error('스캔 실행에 실패했습니다.');
      const result = (await res.json()) as {
        newNotifications: BootstrapPayload['notifications'];
      };
      await fetchBootstrap();
      if (result.newNotifications.length > 0) {
        const first = result.newNotifications[0];
        showNotice(`새 목표가 알림 ${result.newNotifications.length}건: ${first.routeLabel} (${formatKrw(first.currentPrice)})`);
        if (
          data?.settings.alertChannels.webBrowser &&
          typeof Notification !== 'undefined' &&
          Notification.permission === 'granted'
        ) {
          const sched = getFlightScheduleDisplay(first);
          new Notification(first.title, {
            body: `${first.routeLabel} · 가는편 ${sched.outboundSummary}${
              sched.isRoundtrip && sched.returnSummary ? ` · 귀국 ${sched.returnSummary}` : ''
            } · ${formatKrw(first.currentPrice)} (${first.dealGrade})`,
          });
        }
      } else {
        showNotice(`${mode} 스캔 완료: 최신 가격 및 중복 알림 여부를 확인했습니다.`);
      }
    } catch (err) {
      showNotice(err instanceof Error ? err.message : '스캔 오류');
    } finally {
      setScanning(false);
    }
  };

  const handleVerifyFlight = async (
    flight: EnrichedFlightOffer
  ): Promise<VerifyFlightResponse> => {
    const res = await fetch('/api/flights/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        offerId: flight.id,
        origin: flight.departureAirport,
        destination: flight.arrivalAirportCode,
        departureDate: flight.departureDate,
        returnDate: flight.returnDepartureDate ?? flight.returnArrivalDate ?? flight.returnDate,
        countryCode: flight.countryCode,
        cityCode: flight.arrivalCityCode,
        airlineCode: flight.airlineCode,
        flightNumber: flight.flightNumber,
        listedPrice: flight.listedPrice,
      }),
    });
    const result = (await res.json()) as VerifyFlightResponse & { error?: string };
    if (!res.ok) {
      throw new Error(result.error ?? '실시간 좌석 확인에 실패했습니다.');
    }
    await fetchBootstrap();
    if (result.verified && result.matchedOffer) {
      const m = result.matchedOffer;
      setSelectedFlight((prev) =>
        prev && prev.id === flight.id
          ? {
              ...prev,
              listedPrice: m.listedPrice,
              baseFare: m.baseFare,
              fuelSurcharge: m.fuelSurcharge,
              airportTaxes: m.airportTaxes,
              bookingUrl: m.bookingUrl,
              departureDate: m.departureDate,
              arrivalDate: m.arrivalDate,
              departureTime: m.departureTime,
              arrivalTime: m.arrivalTime,
              flightNumber: m.flightNumber || prev.flightNumber,
              durationMinutes: m.durationMinutes || prev.durationMinutes,
              returnDate: m.returnArrivalDate ?? m.returnDate ?? prev.returnDate,
              returnDepartureDate: m.returnDepartureDate ?? prev.returnDepartureDate,
              returnDepartureTime: m.returnDepartureTime ?? prev.returnDepartureTime,
              returnArrivalDate: m.returnArrivalDate ?? prev.returnArrivalDate,
              returnArrivalTime: m.returnArrivalTime ?? prev.returnArrivalTime,
              returnFlightNumber: m.returnFlightNumber ?? prev.returnFlightNumber,
              returnDurationMinutes: m.returnDurationMinutes ?? prev.returnDurationMinutes,
              availabilityStatus: '예약 가능 확인',
              reliability: '높음',
              dataSource: 'SerpApi (Google Flights 실시간 검증 완료)',
              collectedAtKst: result.checkedAtKst,
            }
          : prev
      );
    } else if (result.removedOfferId === flight.id) {
      setSelectedFlight((prev) =>
        prev && prev.id === flight.id
          ? { ...prev, availabilityStatus: '가격 확인 불가', reliability: '낮음' }
          : prev
      );
      showNotice(result.message);
    }
    return result;
  };

  const handleMarkSoldOut = async (offerId: string) => {
    const res = await fetch('/api/flights/mark-sold-out', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ offerId }),
    });
    if (!res.ok) {
      const err = (await res.json()) as { error?: string };
      throw new Error(err.error ?? '매진 처리에 실패했습니다.');
    }
    await fetchBootstrap();
    setSelectedFlight(null);
    showNotice('매진/판매 불가 항공권을 탐색 목록에서 제외했습니다.');
  };

  const handleAddWatchlistFromOffer = async (flight: EnrichedFlightOffer) => {
    const res = await fetch('/api/watchlist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        departureAirport: flight.departureAirport,
        cityCode: flight.arrivalCityCode,
        countryCode: flight.countryCode,
        tripType: flight.tripType,
        includeBaggage: flight.checkedBaggageIncluded,
        targetPriceKrw: Math.round((flight.listedPrice * 0.9) / 1000) * 1000,
      }),
    });
    if (!res.ok) {
      const err = (await res.json()) as { error?: string };
      showNotice(err.error ?? '관심 노선 등록 실패');
      return;
    }
    await fetchBootstrap(true);
    showNotice(`${flight.departureAirport} → ${flight.cityNameKo} 노선을 관심 노선에 등록했습니다.`);
  };

  const handleAddWatchlistManual = async (payload: {
    departureAirport: DepartureAirportCode;
    cityCode: string;
    countryCode: string;
    tripType: TripType;
    includeBaggage: boolean;
    targetPriceKrw: number;
  }) => {
    const res = await fetch('/api/watchlist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = (await res.json()) as { error?: string };
      throw new Error(err.error ?? '관심 노선 등록 실패');
    }
    await fetchBootstrap(true);
    showNotice('관심 노선이 등록되었습니다.');
  };

  const handleAddWatchlistBatch = async (
    items: Array<{
      departureAirport: DepartureAirportCode;
      cityCode: string;
      countryCode: string;
      tripType: TripType;
      includeBaggage: boolean;
      targetPriceKrw: number;
    }>,
    autoExpandLimit = false
  ) => {
    const res = await fetch('/api/watchlist/batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items, autoExpandLimit }),
    });
    if (!res.ok) {
      const err = (await res.json()) as { error?: string };
      throw new Error(err.error ?? '관심 노선 일괄 등록 실패');
    }
    const result = (await res.json()) as {
      created: Array<unknown>;
      skippedDuplicates: number;
    };
    await fetchBootstrap(true);
    showNotice(
      `${result.created.length}개 유효 직항 노선을 관심 노선에 등록했습니다.${
        result.skippedDuplicates > 0 ? ` (중복 ${result.skippedDuplicates}건 제외)` : ''
      }`
    );
  };

  const handleUpdateTargetPrice = async (id: string, targetPriceKrw: number) => {
    await fetch(`/api/watchlist/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetPriceKrw }),
    });
    await fetchBootstrap(true);
    showNotice(`목표 가격을 ${formatKrw(targetPriceKrw)}으로 수정했습니다.`);
  };

  const handleDeleteWatchlist = async (id: string) => {
    await fetch(`/api/watchlist/${id}`, { method: 'DELETE' });
    await fetchBootstrap(true);
  };

  const handleClearWatchlist = async () => {
    await fetch('/api/watchlist', { method: 'DELETE' });
    await fetchBootstrap(true);
    showNotice('등록된 관심 노선 목록을 비웠습니다.');
  };

  const handleAddCard = async (card: Partial<CreditCard>) => {
    await fetch('/api/cards', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(card),
    });
    await fetchBootstrap();
    showNotice('카드 상품이 등록되었습니다.');
  };

  const handleUpdateCard = async (id: string, patch: Partial<CreditCard>) => {
    await fetch(`/api/cards/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    await fetchBootstrap();
  };

  const handleDeleteCard = async (id: string) => {
    await fetch(`/api/cards/${id}`, { method: 'DELETE' });
    await fetchBootstrap();
  };

  const handleScanPromos = async (verifyLiveSeats = false) => {
    try {
      setPromoScanning(true);
      const res = await fetch('/api/promotions/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ verifyLiveSeats }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        throw new Error(err.error ?? '행사 뉴스 수집 중 오류가 발생했습니다.');
      }
      const result = (await res.json()) as {
        fetchedArticlesCount: number;
        extractedPromosCount: number;
        verifiedMatchesCount: number;
        newlyFetchedOffersCount: number;
      };
      await fetchBootstrap();
      showNotice(
        `행사 기사 ${result.fetchedArticlesCount}건 중 ${result.extractedPromosCount}건 추출 · 실제 특가 ${result.verifiedMatchesCount}건 교차 확인 완료${
          result.newlyFetchedOffersCount > 0
            ? ` (신규 운임 ${result.newlyFetchedOffersCount}건 추가)`
            : ''
        }`
      );
    } catch (err) {
      showNotice(err instanceof Error ? err.message : '행사 뉴스 점검 실패');
    } finally {
      setPromoScanning(false);
    }
  };

  const handleTogglePromoVerified = async (id: string, isVerifiedOnFare: boolean) => {
    await fetch(`/api/promotions/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isVerifiedOnFare }),
    });
    await fetchBootstrap();
    showNotice(
      isVerifiedOnFare
        ? '해당 프로모션을 실결제가 쿠폰 계산에 반영했습니다.'
        : '해당 프로모션을 미확인(참고용) 상태로 변경했습니다.'
    );
  };

  const handleDeletePromo = async (id: string) => {
    await fetch(`/api/promotions/${id}`, { method: 'DELETE' });
    await fetchBootstrap();
    showNotice('프로모션 항목을 삭제했습니다.');
  };

  const handleScanLccPromos = async () => {
    try {
      setLccScanning(true);
      const res = await fetch('/api/promotions/lcc-scan', { method: 'POST' });
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        throw new Error(err.error ?? 'LCC 공식 프로모션 점검 실패');
      }
      const result = (await res.json()) as { directCount: number; fallbackCount: number };
      await fetchBootstrap();
      showNotice(
        `국내 7대 LCC 공홈 점검 완료 (공홈 직접 감지 ${result.directCount}곳 · 공식 공지/기사 연동 ${result.fallbackCount}곳)`
      );
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'LCC 점검 오류');
    } finally {
      setLccScanning(false);
    }
  };

  const handleCreateRadar = async (payload: Partial<CustomRadarRule>) => {
    const res = await fetch('/api/radars', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = (await res.json()) as { error?: string };
      throw new Error(err.error ?? '맞춤 레이더 등록에 실패했습니다.');
    }
    await fetchBootstrap(false, true);
    showNotice(`맞춤 레이더 '${payload.name ?? ''}'이 등록되었습니다.`);
  };

  const handlePinFlightAsFixedRadar = async (flight: EnrichedFlightOffer) => {
    const retDate = flight.returnArrivalDate ?? flight.returnDate;
    const effective = getRadarEffectivePrice(flight, flight.checkedBaggageIncluded);
    const suggestedTarget = Math.max(50000, Math.round((effective * 0.92) / 5000) * 5000);
    await handleCreateRadar({
      name: `${flight.departureAirport}→${flight.cityNameKo} (${flight.departureDate.slice(5)}${
        retDate ? `~${retDate.slice(5)}` : ''
      })`,
      mode: 'fixed_date',
      origins: [flight.departureAirport],
      countryCodes: [flight.countryCode],
      cityCodes: [flight.arrivalCityCode],
      tripType: flight.tripType,
      fixedDepartureDate: flight.departureDate,
      fixedReturnDate: retDate,
      includeBaggage: flight.checkedBaggageIncluded,
      targetPriceKrw: suggestedTarget,
      isActive: true,
    });
  };

  const handleToggleRadar = async (id: string, isActive: boolean) => {
    await fetch(`/api/radars/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isActive }),
    });
    await fetchBootstrap(false, true);
  };

  const handleUpdateRadarTarget = async (id: string, targetPriceKrw: number) => {
    await fetch(`/api/radars/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetPriceKrw }),
    });
    await fetchBootstrap(false, true);
    showNotice(`레이더 목표가를 ${formatKrw(targetPriceKrw)}으로 수정했습니다.`);
  };

  const handleDeleteRadar = async (id: string) => {
    await fetch(`/api/radars/${id}`, { method: 'DELETE' });
    await fetchBootstrap(false, true);
    showNotice('맞춤 레이더를 삭제했습니다.');
  };

  const handleCheckRadarNow = async (id: string) => {
    const res = await fetch(`/api/radars/${id}/check-now`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ liveVerify: true }),
    });
    if (!res.ok) {
      const err = (await res.json()) as { error?: string };
      throw new Error(err.error ?? '레이더 실시간 점검에 실패했습니다.');
    }
    const result = (await res.json()) as {
      radar: CustomRadarRule;
      matchedOffer: EnrichedFlightOffer | null;
      notification: BootstrapPayload['notifications'][number] | null;
    };
    await fetchBootstrap(false, true);
    if (result.matchedOffer) {
      showNotice(
        `레이더 점검 완료: ${result.matchedOffer.departureAirport}→${result.matchedOffer.cityNameKo} ${formatKrw(
          result.radar.lastMatchedPriceKrw ?? result.matchedOffer.listedPrice
        )}${result.notification ? ' (목표 조건 도달 알림 발생)' : ''}`
      );
    } else {
      showNotice('레이더 점검 완료: 현재 설정된 조건에 일치하는 직항 특가가 아직 없습니다.');
    }
  };

  const handleSaveSettings = async (patch: Partial<UserSettings>) => {
    if (Array.isArray(patch.excludedCountryCodes)) {
      const normalized = Array.from(
        new Set(patch.excludedCountryCodes.map((c) => c.trim().toUpperCase()).filter(Boolean))
      );
      writeStoredExcludedCountries(normalized);
      const nextSet = new Set(normalized);
      setData((prev) =>
        prev
          ? {
              ...prev,
              settings: { ...prev.settings, ...patch, excludedCountryCodes: normalized },
              countries: prev.countries.map((c) => ({
                ...c,
                isActive: !nextSet.has(c.code.toUpperCase()),
              })),
            }
          : prev
      );
      patch = { ...patch, excludedCountryCodes: normalized };
    }

    if (patch.watchlistMaxCount !== undefined) {
      const clampedMax = Math.min(50, Math.max(1, Math.round(patch.watchlistMaxCount)));
      writeStoredWatchlistMax(clampedMax);
      patch = { ...patch, watchlistMaxCount: clampedMax };
      setData((prev) =>
        prev
          ? {
              ...prev,
              settings: { ...prev.settings, watchlistMaxCount: clampedMax },
            }
          : prev
      );
    }

    if (patch.alertChannels) {
      writeStoredAlertChannels(patch.alertChannels);
      setData((prev) =>
        prev
          ? {
              ...prev,
              settings: { ...prev.settings, alertChannels: patch.alertChannels! },
            }
          : prev
      );
    }

    const corePatch: StoredCoreSettings = {};
    if (patch.searchWindowDays !== undefined) corePatch.searchWindowDays = patch.searchWindowDays;
    if (patch.selectedAirports !== undefined) corePatch.selectedAirports = patch.selectedAirports;
    if (patch.minDaysUntilDeparture !== undefined) {
      corePatch.minDaysUntilDeparture = patch.minDaysUntilDeparture;
    }
    if (patch.maxTicketPriceKrw !== undefined) corePatch.maxTicketPriceKrw = patch.maxTicketPriceKrw;
    if (patch.maxOnewayPriceKrw !== undefined) {
      corePatch.maxOnewayPriceKrw = patch.maxOnewayPriceKrw;
    }
    if (patch.requireCheckedBaggage !== undefined) {
      corePatch.requireCheckedBaggage = patch.requireCheckedBaggage;
    }
    if (patch.defaultTripType !== undefined) corePatch.defaultTripType = patch.defaultTripType;
    if (patch.scanSchedules !== undefined) corePatch.scanSchedules = patch.scanSchedules;
    if (Object.keys(corePatch).length > 0) {
      writeStoredCoreSettings(corePatch);
      setData((prev) =>
        prev
          ? {
              ...prev,
              settings: { ...prev.settings, ...corePatch },
            }
          : prev
      );
    }

    const res = await fetch('/api/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (!res.ok) {
      throw new Error('설정 저장에 실패했습니다.');
    }
    setExplorerFilters((prev) => {
      const next = { ...prev };
      if (patch.searchWindowDays !== undefined) {
        next.windowDays = patch.searchWindowDays;
      }
      if (patch.maxTicketPriceKrw !== undefined && prev.tripType === 'roundtrip') {
        next.maxPrice = patch.maxTicketPriceKrw;
      }
      if (patch.maxOnewayPriceKrw !== undefined && prev.tripType === 'oneway') {
        next.maxPrice = patch.maxOnewayPriceKrw;
      }
      return next;
    });
    await fetchBootstrap();
  };

  const handleAddCountry = async (payload: { code: string; nameKo: string; region: string }) => {
    await fetch('/api/countries', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    await fetchBootstrap();
  };

  const handleToggleCountry = async (code: string, isActive: boolean) => {
    const upper = code.trim().toUpperCase();
    const currentExcluded = new Set(
      (data?.settings.excludedCountryCodes ?? []).map((c) => c.toUpperCase())
    );
    if (isActive) {
      currentExcluded.delete(upper);
    } else {
      currentExcluded.add(upper);
    }
    const nextExcluded = Array.from(currentExcluded);
    writeStoredExcludedCountries(nextExcluded);
    setData((prev) =>
      prev
        ? {
            ...prev,
            settings: { ...prev.settings, excludedCountryCodes: nextExcluded },
            countries: prev.countries.map((c) =>
              c.code.toUpperCase() === upper ? { ...c, isActive } : c
            ),
          }
        : prev
    );

    await fetch(`/api/countries/${upper}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isActive }),
    });
    await fetchBootstrap();
  };

  const handleAddAirline = async (payload: {
    code: string;
    nameKo: string;
    type: 'FSC' | 'LCC';
    officialUrl: string;
  }) => {
    await fetch('/api/airlines', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    await fetchBootstrap();
  };

  const handleToggleAirline = async (code: string, isMonitored: boolean) => {
    await fetch(`/api/airlines/${code}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isMonitored }),
    });
    await fetchBootstrap();
  };

  const handleMarkAllRead = async () => {
    await fetch('/api/notifications/read-all', { method: 'POST' });
    await fetchBootstrap();
  };

  const handleTestTelegram = async (payload: {
    chatId?: string;
    botToken?: string;
  }): Promise<TelegramTestResult> => {
    const res = await fetch('/api/notifications/telegram-test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const result = (await res.json()) as TelegramTestResult;
    if (result.sent) {
      await fetchBootstrap();
      showNotice(`텔레그램 테스트 메시지를 전송했습니다 (Chat ID: ${result.chatId ?? ''}).`);
    }
    return result;
  };

  const handleResetSeed = async () => {
    clearStoredExcludedCountries();
    clearStoredAlertChannels();
    clearStoredWatchlist();
    clearStoredCoreSettings();
    clearStoredRadars();
    await fetch('/api/reset-seed', { method: 'POST' });
    await fetchBootstrap();
    showNotice('모든 데이터를 초기 빈 상태로 초기화했습니다.');
  };

  const activeNavMeta = NAV_ITEMS.find((n) => n.id === activeTab) ?? NAV_ITEMS[0];

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-lg p-6 w-full max-w-md space-y-3">
          <div className="h-5 w-48 bg-slate-200 rounded animate-pulse" />
          <div className="h-4 w-72 bg-slate-100 rounded animate-pulse" />
          <div className="h-24 w-full bg-slate-100 rounded animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-lg p-6 max-w-md space-y-3 text-center">
          <p className="text-sm font-semibold text-slate-900">데이터를 불러올 수 없습니다</p>
          <p className="text-xs text-slate-500">{error ?? '알 수 없는 오류'}</p>
          <button
            onClick={() => fetchBootstrap()}
            className="px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg"
          >
            다시 시도
          </button>
        </div>
      </div>
    );
  }

  const watchedKeySet = new Set(
    data.watchlist.map((w) => `${w.departureAirport}-${w.cityCode}-${w.tripType}`)
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-[252px] shrink-0 bg-white border-r border-slate-200 sticky top-0 h-screen">
        <div className="px-5 py-5 border-b border-slate-200">
          <button
            onClick={() => setActiveTab('dashboard')}
            className="text-lg font-bold font-display tracking-tight text-slate-900 whitespace-nowrap"
          >
            AirRadar KR
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="주 메뉴">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-50 text-blue-700 font-semibold'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 font-medium'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 text-xs text-slate-500 space-y-1">
          <div className="font-medium text-slate-700">
            {data.integrationStatus.activeMode === 'TEST_DATA'
              ? '데이터: 실시간 API 미연동'
              : '데이터: 무료 실시간 API 연동'}
          </div>
          <div className="font-mono text-[11px] tabular-nums">
            출발 제한: {data.integrationStatus.minDepartureDateKst} 이후
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-slate-900/40 flex"
          onClick={() => setMobileMenuOpen(false)}
        >
          <aside
            className="w-64 bg-white h-full border-r border-slate-200 flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <span className="text-base font-bold font-display text-slate-900">AirRadar KR</span>
              <button
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-md text-slate-500"
                aria-label="메뉴 닫기"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm rounded-lg whitespace-nowrap ${
                      active
                        ? 'bg-blue-50 text-blue-700 font-semibold'
                        : 'text-slate-600 hover:bg-slate-100 font-medium'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar (Contextual Breadcrumb + 1-2 Actions) */}
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="메뉴 열기"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline whitespace-nowrap">AirRadar KR</span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">/</span>
              <h1 className="font-semibold text-slate-900 truncate">{activeNavMeta.label}</h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="relative" ref={notifMenuRef}>
              <button
                type="button"
                onClick={() => setNotifMenuOpen((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  notifMenuOpen
                    ? 'border-blue-300 bg-blue-50 text-blue-800'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
                aria-label="최근 알림 미리보기 열기"
                aria-expanded={notifMenuOpen}
                aria-haspopup="dialog"
              >
                <Bell className="w-3.5 h-3.5" />
                <span>알림</span>
                {unreadCount > 0 && (
                  <span className="font-mono font-bold text-blue-700 tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifMenuOpen && (
                <div
                  role="dialog"
                  aria-label="최근 알림 미리보기"
                  className="absolute right-0 mt-2 w-[min(92vw,380px)] bg-white border border-slate-200 rounded-xl shadow-xl z-50 overflow-hidden"
                >
                  <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50/70">
                    <div className="flex items-center gap-2 min-w-0">
                      <Bell className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                      <span className="text-xs font-semibold text-slate-900">최근 알림</span>
                      {unreadCount > 0 && (
                        <span className="text-[11px] font-mono font-semibold text-blue-700 tabular-nums">
                          미읽음 {unreadCount}건
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={handleMarkAllRead}
                          className="text-[11px] font-medium text-blue-700 hover:text-blue-800"
                        >
                          모두 읽음
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setNotifMenuOpen(false)}
                        className="text-slate-400 hover:text-slate-700 p-0.5 rounded"
                        aria-label="알림 미리보기 닫기"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-100">
                    {data.notifications.length === 0 ? (
                      <div className="px-4 py-8 text-center text-xs text-slate-500 space-y-1">
                        <p className="font-medium text-slate-700">최근 발송된 알림이 없습니다.</p>
                        <p>목표 가격 또는 S·A급 특가가 감지되면 이곳에 표시됩니다.</p>
                      </div>
                    ) : (
                      data.notifications.slice(0, 7).map((n) => {
                        const retArrDate = n.returnArrivalDate ?? n.returnDate;
                        const tripDays = retArrDate
                          ? getTripDurationDays({
                              tripType: 'roundtrip',
                              departureDate: n.departureDate,
                              returnDate: n.returnDate,
                              returnArrivalDate: n.returnArrivalDate,
                            })
                          : null;
                        return (
                          <button
                            key={n.id}
                            type="button"
                            onClick={openNotificationHistory}
                            className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors space-y-1 ${
                              !n.isRead ? 'bg-blue-50/40' : ''
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-1.5 min-w-0">
                                {!n.isRead && (
                                  <span
                                    className="w-1.5 h-1.5 rounded-full bg-blue-600 shrink-0"
                                    aria-label="새 알림"
                                  />
                                )}
                                <span className="text-xs font-semibold text-slate-900 truncate">
                                  {n.routeLabel}
                                  {tripDays !== null && (
                                    <span className="ml-1 font-semibold text-blue-700 tabular-nums">
                                      ({tripDays}일)
                                    </span>
                                  )}
                                </span>
                              </div>
                              <DealGradeTag grade={n.dealGrade} discountRate={n.discountRate} />
                            </div>

                            <div className="flex items-baseline justify-between gap-2">
                              <span className="text-sm font-bold font-mono text-slate-900 tabular-nums">
                                {formatKrw(n.currentPrice)}
                              </span>
                              <span className="text-[11px] text-slate-500 truncate">
                                {n.airlineName} · {n.reason}
                              </span>
                            </div>

                            <p className="text-[11px] text-slate-600 font-mono tabular-nums">
                              가는: {n.departureDate}
                              {n.departureTime ? ` ${n.departureTime}` : ''}
                              {n.arrivalTime ? `→${n.arrivalTime}` : ''}
                            </p>
                            {retArrDate && (
                              <p className="text-[11px] text-slate-600 font-mono tabular-nums">
                                귀국:{' '}
                                {n.returnDepartureTime
                                  ? `${n.returnDepartureDate ?? retArrDate} ${n.returnDepartureTime}→${n.returnArrivalTime ?? ''}`
                                  : `${retArrDate} 도착 (시간 미확인)`}
                              </p>
                            )}

                            <p className="text-[11px] text-slate-400 tabular-nums">
                              {n.channel} · {n.checkedTimeKst} KST
                            </p>
                          </button>
                        );
                      })
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={openNotificationHistory}
                    className="w-full px-4 py-2.5 border-t border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-blue-700 flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <span>전체 알림 이력 보기 (총 {data.notifications.length}건)</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            <button
              onClick={() => handleRunScan('전체 탐색')}
              disabled={scanning}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-700 text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
              <span>{scanning ? '탐색 중...' : '전체 탐색 실행'}</span>
            </button>
          </div>
        </header>

        {/* Action Feedback Banner */}
        {bannerNotice && (
          <div className="bg-slate-900 text-white text-xs px-6 py-2.5 flex items-center justify-between gap-4">
            <span>{bannerNotice}</span>
            <button
              onClick={() => setBannerNotice(null)}
              className="text-slate-300 hover:text-white"
              aria-label="알림 닫기"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Active View Viewport */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1360px] w-full mx-auto">
          {activeTab === 'dashboard' && (
            <DashboardView
              offers={enrichedOffers}
              countries={visibleCountries}
              allCountries={data.countries}
              excludedCountryCodes={Array.from(excludedSet)}
              unexpectedDeals={unexpectedDeals}
              promoNews={data.promoNews ?? []}
              lastPromoScanAtKst={data.lastPromoScanAtKst}
              lccMonitorFeeds={data.lccMonitorFeeds ?? []}
              lastLccScanAtKst={data.lastLccScanAtKst}
              promoScanning={promoScanning}
              lccScanning={lccScanning}
              customRadars={data.customRadars ?? []}
              searchLogs={data.searchLogs}
              integrationStatus={data.integrationStatus}
              minDaysUntilDeparture={data.settings.minDaysUntilDeparture}
              onSelectFlight={setSelectedFlight}
              onSelectMatchedOffer={(offerId) => {
                const found = enrichedOffers.find((o) => o.id === offerId);
                if (found) setSelectedFlight(found);
                else showNotice('해당 항공편이 현재 제외 조건 또는 마감으로 목록에 없습니다.');
              }}
              onNavigateCountry={(countryCode) => {
                setExplorerFilters((prev) => ({
                  ...prev,
                  mode: 'explore',
                  countryCode,
                  cityCode: 'ALL',
                }));
                setActiveTab('explorer');
              }}
              onNavigateAirport={(airport) => {
                setExplorerFilters((prev) => ({
                  ...prev,
                  mode: 'explore',
                  airports: [airport],
                }));
                setActiveTab('explorer');
              }}
              onNavigateExplorer={() => setActiveTab('explorer')}
              onNavigatePromos={() => setActiveTab('cards')}
              onNavigateWatchlist={() => setActiveTab('watchlist')}
              onScanPromos={() => handleScanPromos(false)}
              onScanLccPromos={handleScanLccPromos}
            />
          )}

          {activeTab === 'explorer' && (
            <ExplorerView
              offers={enrichedOffers}
              countries={data.countries}
              cities={data.cities}
              airlines={data.airlines}
              watchlist={data.watchlist}
              settings={data.settings}
              searchLogs={data.searchLogs}
              todayKst={data.integrationStatus.todayKst}
              scanning={scanning}
              filters={explorerFilters}
              onChangeFilters={setExplorerFilters}
              onUpdateExcludedCountries={(codes) =>
                handleSaveSettings({ excludedCountryCodes: codes })
              }
              onRunScan={handleRunScan}
              onSelectFlight={setSelectedFlight}
              onAddWatchlist={handleAddWatchlistFromOffer}
            />
          )}

          {activeTab === 'calendar' && (
            <CalendarView
              offers={enrichedOffers}
              cities={data.cities.filter((c) => !excludedSet.has(c.countryCode.toUpperCase()))}
              todayKst={data.integrationStatus.todayKst}
              minDaysUntilDeparture={data.settings.minDaysUntilDeparture}
              onSelectFlight={setSelectedFlight}
            />
          )}

          {activeTab === 'map' && (
            <MapView
              offers={enrichedOffers}
              airports={data.airports}
              cities={data.cities}
              countries={visibleCountries}
              minDaysUntilDeparture={data.settings.minDaysUntilDeparture}
              onSelectFlight={setSelectedFlight}
            />
          )}

          {activeTab === 'watchlist' && (
            <WatchlistView
              watchlist={data.watchlist}
              customRadars={data.customRadars ?? []}
              offers={enrichedOffers}
              cities={data.cities}
              countries={data.countries}
              settings={data.settings}
              todayKst={data.integrationStatus.todayKst}
              onAddWatchlistBatch={handleAddWatchlistBatch}
              onUpdateTargetPrice={handleUpdateTargetPrice}
              onDeleteWatchlist={handleDeleteWatchlist}
              onClearWatchlist={handleClearWatchlist}
              onUpdateWatchlistMaxCount={(maxCount) =>
                handleSaveSettings({ watchlistMaxCount: maxCount })
              }
              onCreateRadar={handleCreateRadar}
              onToggleRadar={handleToggleRadar}
              onUpdateRadarTarget={handleUpdateRadarTarget}
              onDeleteRadar={handleDeleteRadar}
              onCheckRadarNow={handleCheckRadarNow}
              onSelectFlight={setSelectedFlight}
            />
          )}

          {activeTab === 'cards' && (
            <CardsPromoView
              cards={data.creditCards}
              promotions={data.promotions}
              promoNews={data.promoNews ?? []}
              lastPromoScanAtKst={data.lastPromoScanAtKst}
              lccMonitorFeeds={data.lccMonitorFeeds ?? []}
              lastLccScanAtKst={data.lastLccScanAtKst}
              promoScanning={promoScanning}
              lccScanning={lccScanning}
              serpapiConfigured={data.integrationStatus.serpapiConfigured}
              airlines={data.airlines}
              onAddCard={handleAddCard}
              onUpdateCard={handleUpdateCard}
              onDeleteCard={handleDeleteCard}
              onScanPromos={handleScanPromos}
              onScanLccPromos={handleScanLccPromos}
              onTogglePromoVerified={handleTogglePromoVerified}
              onDeletePromo={handleDeletePromo}
              onSelectMatchedOffer={(offerId) => {
                const found = enrichedOffers.find((o) => o.id === offerId);
                if (found) setSelectedFlight(found);
                else showNotice('해당 항공편이 현재 제외 조건 또는 마감으로 목록에 없습니다.');
              }}
            />
          )}

          {activeTab === 'feasibility' && (
            <FeasibilityView
              items={data.feasibilityReport}
              integrationStatus={data.integrationStatus}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              settings={data.settings}
              countries={data.countries}
              cities={data.cities}
              airlines={data.airlines}
              watchlist={data.watchlist}
              notifications={data.notifications}
              searchLogs={data.searchLogs}
              integrationStatus={data.integrationStatus}
              onSaveSettings={handleSaveSettings}
              onAddWatchlist={handleAddWatchlistManual}
              onDeleteWatchlist={handleDeleteWatchlist}
              onAddCountry={handleAddCountry}
              onToggleCountry={handleToggleCountry}
              onAddAirline={handleAddAirline}
              onToggleAirline={handleToggleAirline}
              onMarkAllRead={handleMarkAllRead}
              onRunScan={handleRunScan}
              onTestTelegram={handleTestTelegram}
              onResetSeed={handleResetSeed}
              focusSection={settingsFocusSection}
              onFocusSectionHandled={handleSettingsFocusHandled}
            />
          )}
        </main>
      </div>

      {/* Screen 6: Flight Detail Slide-Over */}
      <FlightDetailModal
        flight={selectedFlight}
        allOffers={enrichedOffers}
        airlines={data.airlines}
        creditCards={data.creditCards}
        promotions={data.promotions}
        customRadars={data.customRadars ?? []}
        requireBaggage={data.settings.requireCheckedBaggage}
        serpapiConfigured={data.integrationStatus.serpapiConfigured}
        isWatched={
          selectedFlight
            ? watchedKeySet.has(
                `${selectedFlight.departureAirport}-${selectedFlight.arrivalCityCode}-${selectedFlight.tripType}`
              )
            : false
        }
        onClose={() => setSelectedFlight(null)}
        onAddWatchlist={handleAddWatchlistFromOffer}
        onPinFixedRadar={handlePinFlightAsFixedRadar}
        onVerifyFlight={handleVerifyFlight}
        onMarkSoldOut={handleMarkSoldOut}
        onSelectFlight={setSelectedFlight}
      />
    </div>
  );
}
