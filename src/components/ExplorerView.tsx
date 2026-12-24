import {
  AlertTriangle,
  ArrowUpDown,
  Ban,
  BookmarkPlus,
  CalendarRange,
  Check,
  Clock,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  Airline,
  City,
  Country,
  DealGrade,
  DepartureAirportCode,
  EnrichedFlightOffer,
  SearchLog,
  TripType,
  UserSettings,
  WatchlistItem,
} from '../types/flight';
import {
  buildWeekdayComboSummaries,
  diffDaysKst,
  formatDurationKo,
  formatKrw,
  getBookingSourceMeta,
  getTripDurationDays,
  getWeekdayIndexKst,
} from '../utils/flightCalc';
import { DealGradeTag, ReliabilityLabel } from './GradeBadge';

export type TripDurationPreset = 'ALL' | 'short' | 'medium' | 'long';

export interface ExplorerFilterState {
  mode: 'explore' | 'focus';
  airports: DepartureAirportCode[];
  countryCode: string;
  cityCode: string;
  tripType: TripType;
  baggageFilter: 'all' | 'included_only' | 'not_included';
  gradeFilter: 'ALL' | DealGrade;
  airlineCode: string;
  maxPrice: number;
  windowDays: 30 | 60 | 90 | 180;
  tripDurationPreset: TripDurationPreset;
  tripDays: number | 'ALL';
  tripDaysPlusOne: boolean;
  weekdayCombo: string | 'ALL';
  verifiedOnly: boolean;
  cardAssociatedOnly?: boolean;
  primeTimeOnly?: boolean;
  maxLeaveDays?: 'ALL' | 0 | 1 | 2;
  sortBy: 'listed' | 'realPay' | 'discount' | 'drop' | 'date' | 'recommend';
  query: string;
}

interface ExplorerViewProps {
  offers: EnrichedFlightOffer[];
  countries: Country[];
  cities: City[];
  airlines: Airline[];
  watchlist: WatchlistItem[];
  settings: UserSettings;
  searchLogs: SearchLog[];
  todayKst: string;
  scanning: boolean;
  filters: ExplorerFilterState;
  onChangeFilters: (next: ExplorerFilterState) => void;
  onUpdateExcludedCountries: (codes: string[]) => Promise<void>;
  onRunScan: (mode: '전체 탐색' | '집중 추적', windowDays?: 30 | 60 | 90 | 180) => Promise<void>;
  onSelectFlight: (flight: EnrichedFlightOffer) => void;
  onAddWatchlist: (flight: EnrichedFlightOffer) => Promise<void>;
}

function presetForSingleDay(days: number): TripDurationPreset {
  if (days <= 5) return 'short';
  if (days <= 10) return 'medium';
  return 'long';
}

export function ExplorerView({
  offers,
  countries,
  cities,
  airlines,
  watchlist,
  settings,
  searchLogs,
  todayKst,
  scanning,
  filters,
  onChangeFilters,
  onUpdateExcludedCountries,
  onRunScan,
  onSelectFlight,
  onAddWatchlist,
}: ExplorerViewProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [excludeInput, setExcludeInput] = useState<string>('');
  const minDays = Math.max(10, settings.minDaysUntilDeparture);

  const activeSettingBudget =
    filters.tripType === 'oneway' ? settings.maxOnewayPriceKrw : settings.maxTicketPriceKrw;

  const priceOptions = useMemo(() => {
    const base = [150000, 200000, 250000, 300000, 400000, 500000, 600000, 1500000];
    const unique = Array.from(new Set([...base, activeSettingBudget, filters.maxPrice])).sort(
      (a, b) => a - b
    );
    return unique;
  }, [activeSettingBudget, filters.maxPrice]);

  const tripDayOptions = useMemo(() => {
    const daySet = new Set<number>([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 14]);
    for (const o of offers) {
      if (!o.isDirect || o.tripType !== 'roundtrip') continue;
      const d = getTripDurationDays(o);
      if (d !== null && d >= 1 && d <= 60) {
        daySet.add(d);
      }
    }
    if (filters.tripDays !== 'ALL') {
      daySet.add(filters.tripDays);
    }
    return Array.from(daySet).sort((a, b) => a - b);
  }, [offers, filters.tripDays]);

  const excludedCodeSet = useMemo(() => {
    const codes = new Set(
      (settings.excludedCountryCodes ?? []).map((c) => c.trim().toUpperCase()).filter(Boolean)
    );
    for (const c of countries) {
      if (!c.isActive) codes.add(c.code.trim().toUpperCase());
    }
    return codes;
  }, [settings.excludedCountryCodes, countries]);

  // Instant suggestions when user types a country name or code (e.g. "중국" or "CN")
  const excludeSuggestions = useMemo(() => {
    const tokens = excludeInput
      .split(',')
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);
    const last = tokens[tokens.length - 1] ?? '';
    if (!last) return [];
    return countries.filter(
      (c) =>
        !excludedCodeSet.has(c.code.toUpperCase()) &&
        (c.nameKo.toLowerCase().includes(last) || c.code.toLowerCase() === last)
    );
  }, [excludeInput, countries, excludedCodeSet]);

  const commitExcludeInput = async (explicitCode?: string) => {
    const next = new Set(Array.from(excludedCodeSet));
    if (explicitCode) {
      next.add(explicitCode.trim().toUpperCase());
    } else {
      const tokens = excludeInput
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);
      for (const t of tokens) {
        const match = countries.find(
          (c) =>
            c.nameKo.toLowerCase() === t ||
            c.code.toLowerCase() === t ||
            c.nameKo.toLowerCase().includes(t)
        );
        if (match) next.add(match.code.toUpperCase());
      }
    }
    if (filters.countryCode !== 'ALL' && next.has(filters.countryCode.toUpperCase())) {
      onChangeFilters({ ...filters, countryCode: 'ALL', cityCode: 'ALL' });
    }
    setExcludeInput('');
    await onUpdateExcludedCountries(Array.from(next));
  };

  const removeExcludedCountry = async (code: string) => {
    const upper = code.trim().toUpperCase();
    const next = Array.from(excludedCodeSet).filter((c) => c !== upper);
    await onUpdateExcludedCountries(next);
  };

  const availableCities = useMemo(() => {
    const visibleCities = cities.filter(
      (c) => !excludedCodeSet.has(c.countryCode.toUpperCase())
    );
    return filters.countryCode === 'ALL'
      ? visibleCities
      : visibleCities.filter((c) => c.countryCode.toUpperCase() === filters.countryCode.toUpperCase());
  }, [cities, filters.countryCode, excludedCodeSet]);

  const watchedKeys = useMemo(() => {
    return new Set(watchlist.map((w) => `${w.departureAirport}-${w.cityCode}-${w.tripType}`));
  }, [watchlist]);

  // Base matches before verifiedOnly & weekdayCombo (used for accurate verified vs cached counts & weekday summary)
  const baseMatchedOffers = useMemo(() => {
    const q = filters.query.trim().toLowerCase();
    return offers.filter((o) => {
      if (!o.isDirect) return false;
      if (o.availabilityStatus === '가격 확인 불가') return false;
      if (excludedCodeSet.has(o.countryCode.toUpperCase())) {
        return false;
      }
      if (o.daysUntilDeparture < minDays) return false;
      if (o.daysUntilDeparture > filters.windowDays) return false;
      if (o.tripType !== filters.tripType) return false;

      if (filters.mode === 'focus') {
        const isWatched = watchedKeys.has(`${o.departureAirport}-${o.arrivalCityCode}-${o.tripType}`);
        if (!isWatched) return false;
      }

      if (
        filters.airports.length > 0 &&
        !filters.airports.includes(o.departureAirport)
      ) {
        return false;
      }
      if (filters.countryCode !== 'ALL' && o.countryCode !== filters.countryCode) return false;
      if (filters.cityCode !== 'ALL' && o.arrivalCityCode !== filters.cityCode) return false;
      if (filters.airlineCode !== 'ALL' && o.airlineCode !== filters.airlineCode) return false;

      if (filters.baggageFilter === 'included_only' && !o.checkedBaggageIncluded) return false;
      if (filters.baggageFilter === 'not_included' && o.checkedBaggageIncluded) return false;

      if (filters.gradeFilter !== 'ALL' && o.dealGrade !== filters.gradeFilter) return false;
      if (o.listedPrice > filters.maxPrice) return false;

      if (filters.tripType === 'roundtrip') {
        if (filters.tripDays !== 'ALL') {
          const d = getTripDurationDays(o);
          if (d === null) return false;
          const matchesExact = d === filters.tripDays;
          const matchesPlusOne = filters.tripDaysPlusOne && d === filters.tripDays + 1;
          if (!matchesExact && !matchesPlusOne) return false;
        } else if (filters.tripDurationPreset !== 'ALL') {
          const d = getTripDurationDays(o);
          if (d === null) return false;
          if (filters.tripDurationPreset === 'short' && (d < 2 || d > 5)) return false;
          if (filters.tripDurationPreset === 'medium' && (d < 6 || d > 10)) return false;
          if (filters.tripDurationPreset === 'long' && d < 11) return false;
        }
      }

      if (q) {
        const hay = `${o.cityNameKo} ${o.countryNameKo} ${o.airlineNameKo} ${o.departureAirport} ${o.arrivalAirportCode}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }, [offers, filters, watchedKeys, excludedCodeSet]);

  // Pool specifically for short-stay (2~5일) weekday combination summary under active non-duration filters
  const shortStayPoolForWeekday = useMemo(() => {
    if (filters.tripType !== 'roundtrip') return [];
    const q = filters.query.trim().toLowerCase();
    return offers.filter((o) => {
      if (!o.isDirect || o.availabilityStatus === '가격 확인 불가') return false;
      if (excludedCodeSet.has(o.countryCode.toUpperCase())) return false;
      if (o.daysUntilDeparture < minDays || o.daysUntilDeparture > filters.windowDays) return false;
      if (o.tripType !== 'roundtrip') return false;
      if (filters.verifiedOnly && o.availabilityStatus !== '예약 가능 확인') return false;
      if (filters.mode === 'focus') {
        if (!watchedKeys.has(`${o.departureAirport}-${o.arrivalCityCode}-${o.tripType}`)) return false;
      }
      if (filters.airports.length > 0 && !filters.airports.includes(o.departureAirport)) return false;
      if (filters.countryCode !== 'ALL' && o.countryCode !== filters.countryCode) return false;
      if (filters.cityCode !== 'ALL' && o.arrivalCityCode !== filters.cityCode) return false;
      if (filters.airlineCode !== 'ALL' && o.airlineCode !== filters.airlineCode) return false;
      if (filters.baggageFilter === 'included_only' && !o.checkedBaggageIncluded) return false;
      if (filters.baggageFilter === 'not_included' && o.checkedBaggageIncluded) return false;
      if (filters.gradeFilter !== 'ALL' && o.dealGrade !== filters.gradeFilter) return false;
      if (o.listedPrice > filters.maxPrice) return false;
      const d = getTripDurationDays(o);
      if (d === null || d < 2 || d > 5) return false;
      if (q) {
        const hay = `${o.cityNameKo} ${o.countryNameKo} ${o.airlineNameKo} ${o.departureAirport} ${o.arrivalAirportCode}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [offers, filters, watchedKeys, excludedCodeSet]);

  const weekdayCombos = useMemo(
    () => buildWeekdayComboSummaries(shortStayPoolForWeekday),
    [shortStayPoolForWeekday]
  );

  const verifiedMatchCount = useMemo(
    () => baseMatchedOffers.filter((o) => o.availabilityStatus === '예약 가능 확인').length,
    [baseMatchedOffers]
  );
  const cardAssociatedMatchCount = useMemo(
    () => baseMatchedOffers.filter((o) => o.realPay.associatedCards.length > 0).length,
    [baseMatchedOffers]
  );
  const cachedMatchCount = baseMatchedOffers.length - verifiedMatchCount;

  const filteredOffers = useMemo(() => {
    return baseMatchedOffers
      .filter((o) => {
        if (filters.verifiedOnly && o.availabilityStatus !== '예약 가능 확인') return false;
        if (filters.cardAssociatedOnly && o.realPay.associatedCards.length === 0) return false;
        if (filters.primeTimeOnly && o.scheduleTier !== 'prime' && o.scheduleTier !== 'after_work') {
          return false;
        }
        if (
          typeof filters.maxLeaveDays === 'number' &&
          o.requiredAnnualLeaveDays > filters.maxLeaveDays
        ) {
          return false;
        }
        if (filters.tripType === 'roundtrip' && filters.weekdayCombo !== 'ALL') {
          const retArrDate = o.returnArrivalDate ?? o.returnDate;
          if (!retArrDate) return false;
          const comboKey = `${getWeekdayIndexKst(o.departureDate)}-${getWeekdayIndexKst(retArrDate)}`;
          if (comboKey !== filters.weekdayCombo) return false;
        }
        return true;
      })
      .sort((a, b) => {
        switch (filters.sortBy) {
          case 'recommend': {
            const scoreA = a.realPay.estimatedFinalPrice - a.scheduleScore * 1800 + a.requiredAnnualLeaveDays * 15000;
            const scoreB = b.realPay.estimatedFinalPrice - b.scheduleScore * 1800 + b.requiredAnnualLeaveDays * 15000;
            return scoreA - scoreB;
          }
          case 'realPay':
            return a.realPay.estimatedFinalPrice - b.realPay.estimatedFinalPrice;
          case 'discount':
            return b.discountRate - a.discountRate;
          case 'drop':
            return b.recentDropRate - a.recentDropRate;
          case 'date':
            return a.departureDate.localeCompare(b.departureDate);
          case 'listed':
          default:
            return a.listedPrice - b.listedPrice;
        }
      });
  }, [
    baseMatchedOffers,
    filters.verifiedOnly,
    filters.cardAssociatedOnly,
    filters.primeTimeOnly,
    filters.maxLeaveDays,
    filters.tripType,
    filters.weekdayCombo,
    filters.sortBy,
  ]);

  const filteredMinListedPrice = useMemo(() => {
    if (filteredOffers.length === 0) return 0;
    return Math.min(...filteredOffers.map((o) => o.listedPrice));
  }, [filteredOffers]);

  // Scan & Cache Freshness Summary
  const freshnessMeta = useMemo(() => {
    const lastFullScan = searchLogs.find((l) => l.mode === '전체 탐색' && l.status !== '실패');
    const lastAnyScan = searchLogs[0];
    const cacheDates: string[] = [];
    let maxDaysOut = 0;
    for (const o of offers) {
      if (o.daysUntilDeparture > maxDaysOut) maxDaysOut = o.daysUntilDeparture;
      const meta = getBookingSourceMeta(o.bookingUrl, o.dataSource, o.isTestData);
      if (meta.cacheDateText) cacheDates.push(meta.cacheDateText);
    }
    cacheDates.sort();
    const oldestCache = cacheDates[0] ?? null;
    const latestCache = cacheDates[cacheDates.length - 1] ?? null;
    const oldestAgeDays = oldestCache ? Math.max(0, diffDaysKst(oldestCache, todayKst)) : null;
    return {
      lastFullScanKst: lastFullScan?.executedAtKst ?? null,
      lastAnyScanKst: lastAnyScan?.executedAtKst ?? null,
      oldestCache,
      latestCache,
      oldestAgeDays,
      maxDaysOut,
    };
  }, [searchLogs, offers, todayKst]);

  const handleWatch = async (e: React.MouseEvent, flight: EnrichedFlightOffer) => {
    e.stopPropagation();
    setBusyId(flight.id);
    try {
      await onAddWatchlist(flight);
    } finally {
      setBusyId(null);
    }
  };

  const applyDurationPreset = (preset: TripDurationPreset) => {
    onChangeFilters({
      ...filters,
      tripDurationPreset: preset,
      tripDays: 'ALL',
      tripDaysPlusOne: false,
      weekdayCombo: preset === 'short' ? filters.weekdayCombo : 'ALL',
    });
  };

  const activeDurationLabel = (() => {
    if (filters.tripType !== 'roundtrip') return null;
    if (filters.tripDays !== 'ALL') {
      return filters.tripDaysPlusOne
        ? `${filters.tripDays}~${filters.tripDays + 1}일`
        : `${filters.tripDays}일`;
    }
    if (filters.tripDurationPreset === 'short') return '단기 2~5일';
    if (filters.tripDurationPreset === 'medium') return '중기 6~10일';
    if (filters.tripDurationPreset === 'long') return '장기 11일+';
    return null;
  })();

  const activeWeekdayLabel =
    filters.weekdayCombo !== 'ALL'
      ? weekdayCombos.find((w) => w.comboKey === filters.weekdayCombo)?.comboLabel ?? null
      : null;

  return (
    <div className="space-y-5">
      {/* Mode Selector + Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
          {/* A. 전체 탐색 vs B. 집중 추적 */}
          <div className="inline-flex p-1 bg-slate-100 rounded-lg">
            <button
              onClick={() =>
                onChangeFilters({
                  ...filters,
                  mode: 'explore',
                })
              }
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                filters.mode === 'explore'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              A. 전체 탐색 모드 (목적지 무관 최저가)
            </button>
            <button
              onClick={() =>
                onChangeFilters({
                  ...filters,
                  mode: 'focus',
                })
              }
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                filters.mode === 'focus'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              B. 집중 추적 모드 (관심 노선만 · {watchlist.length})
            </button>
          </div>

          {/* Trip Type & Window (30 / 60 / 90 / 180일) */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex p-1 bg-slate-100 rounded-lg">
              <button
                onClick={() =>
                  onChangeFilters({
                    ...filters,
                    tripType: 'roundtrip',
                    maxPrice: settings.maxTicketPriceKrw,
                  })
                }
                className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                  filters.tripType === 'roundtrip'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                왕복
              </button>
              <button
                onClick={() =>
                  onChangeFilters({
                    ...filters,
                    tripType: 'oneway',
                    maxPrice: settings.maxOnewayPriceKrw,
                    weekdayCombo: 'ALL',
                  })
                }
                className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                  filters.tripType === 'oneway'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                편도
              </button>
            </div>

            <div
              className="inline-flex p-1 bg-slate-100 rounded-lg"
              role="group"
              aria-label="탐색 기간 선택"
            >
              {([30, 60, 90, 180] as const).map((days) => (
                <button
                  key={days}
                  type="button"
                  onClick={() => onChangeFilters({ ...filters, windowDays: days })}
                  title={
                    days === 180
                      ? '연말·연초 성수기 이후 1~2월 및 봄 비수기(최대 6개월)까지 조회'
                      : `출발 ${days}일 이내 항공편 조회`
                  }
                  className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap tabular-nums ${
                    filters.windowDays === days
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {days}일
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Multi-axis Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3">
          <div className="relative xl:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={filters.query}
              onChange={(e) => onChangeFilters({ ...filters, query: e.target.value })}
              placeholder="도시, 국가, 항공사 검색 (예: 다카마쓰, 에어로케이)"
              className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>

          <div
            className="flex flex-wrap items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1"
            role="group"
            aria-label="출발 공항 복수 선택"
          >
            <button
              type="button"
              onClick={() => onChangeFilters({ ...filters, airports: [] })}
              className={`px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                filters.airports.length === 0
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-600 hover:bg-white'
              }`}
            >
              전체
            </button>
            {(['ICN', 'GMP', 'CJJ', 'PUS'] as DepartureAirportCode[]).map((code) => {
              const selected = filters.airports.includes(code);
              const label =
                code === 'ICN'
                  ? '인천'
                  : code === 'GMP'
                  ? '김포'
                  : code === 'CJJ'
                  ? '청주'
                  : '김해';
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => {
                    const next = selected
                      ? filters.airports.filter((c) => c !== code)
                      : [...filters.airports, code];
                    onChangeFilters({ ...filters, airports: next });
                  }}
                  className={`px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    selected
                      ? 'bg-blue-700 text-white'
                      : 'text-slate-600 hover:bg-white'
                  }`}
                >
                  {label}({code})
                </button>
              );
            })}
          </div>

          <select
            value={filters.countryCode}
            onChange={(e) =>
              onChangeFilters({
                ...filters,
                countryCode: e.target.value,
                cityCode: 'ALL',
              })
            }
            aria-label="목적 국가"
            className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
          >
            <option value="ALL">목적 국가 전체</option>
            {countries
              .filter((c) => c.isActive && !excludedCodeSet.has(c.code.toUpperCase()))
              .map((c) => (
                <option key={c.code} value={c.code}>
                  {c.nameKo}
                </option>
              ))}
          </select>

          <select
            value={filters.cityCode}
            onChange={(e) => onChangeFilters({ ...filters, cityCode: e.target.value })}
            aria-label="도착 도시"
            className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
          >
            <option value="ALL">도착 도시 전체</option>
            {availableCities.map((city) => (
              <option key={city.code} value={city.code}>
                {city.nameKo} ({city.airportCode})
              </option>
            ))}
          </select>

          <select
            value={filters.airlineCode}
            onChange={(e) => onChangeFilters({ ...filters, airlineCode: e.target.value })}
            aria-label="항공사"
            className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
          >
            <option value="ALL">항공사 전체</option>
            {airlines.map((a) => (
              <option key={a.code} value={a.code}>
                {a.nameKo} ({a.code})
              </option>
            ))}
          </select>

          <select
            value={filters.baggageFilter}
            onChange={(e) =>
              onChangeFilters({
                ...filters,
                baggageFilter: e.target.value as ExplorerFilterState['baggageFilter'],
              })
            }
            aria-label="수하물 여부"
            className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
          >
            <option value="all">수하물 조건 전체</option>
            <option value="included_only">위탁 수하물 포함만</option>
            <option value="not_included">위탁 미포함 운임만</option>
          </select>
        </div>

        {/* Trip Duration Presets + Individual Day Sync */}
        {filters.tripType === 'roundtrip' && (
          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-600 inline-flex items-center gap-1 mr-1">
              <CalendarRange className="w-3.5 h-3.5 text-slate-400" />
              <span>일정 기간 프리셋:</span>
            </span>
            {(
              [
                { id: 'short', label: '단기 2~5일' },
                { id: 'medium', label: '중기 6~10일' },
                { id: 'long', label: '장기 11일 이상' },
                { id: 'ALL', label: '초기화/전체 일정' },
              ] as const
            ).map((preset) => {
              const isPresetActive =
                preset.id === 'ALL'
                  ? filters.tripDurationPreset === 'ALL' && filters.tripDays === 'ALL'
                  : filters.tripDurationPreset === preset.id;
              const isRangeExact = isPresetActive && filters.tripDays === 'ALL';
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyDurationPreset(preset.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                    isRangeExact
                      ? 'bg-blue-700 text-white border-blue-700'
                      : isPresetActive
                        ? 'bg-blue-50 text-blue-800 border-blue-300'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}

            <div
              className={`inline-flex items-center gap-2 text-xs ml-1 px-2.5 py-1 rounded-md border ${
                filters.tripDays !== 'ALL' || filters.tripDurationPreset !== 'ALL'
                  ? 'bg-blue-50/70 border-blue-200 text-slate-800'
                  : 'bg-white border-slate-200 text-slate-600'
              }`}
            >
              <span className="font-medium whitespace-nowrap">일수 지정:</span>
              <select
                value={filters.tripDays}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === 'ALL') {
                    onChangeFilters({
                      ...filters,
                      tripDays: 'ALL',
                      tripDaysPlusOne: false,
                    });
                  } else {
                    const num = Number(val);
                    const syncedPreset = presetForSingleDay(num);
                    onChangeFilters({
                      ...filters,
                      tripDays: num,
                      tripDurationPreset: syncedPreset,
                      weekdayCombo: syncedPreset === 'short' ? filters.weekdayCombo : 'ALL',
                    });
                  }
                }}
                aria-label="여행 일정 기간"
                className="px-2 py-0.5 border border-slate-200 rounded bg-white text-xs font-mono tabular-nums text-slate-800 focus:outline-none focus:border-blue-600"
              >
                <option value="ALL">
                  {filters.tripDurationPreset === 'short'
                    ? '2~5일 전체 (프리셋)'
                    : filters.tripDurationPreset === 'medium'
                      ? '6~10일 전체 (프리셋)'
                      : filters.tripDurationPreset === 'long'
                        ? '11일+ 전체 (프리셋)'
                        : '전체 일수'}
                </option>
                {tripDayOptions.map((days) => (
                  <option key={days} value={days}>
                    {days}일
                  </option>
                ))}
              </select>
              <label
                className={`inline-flex items-center gap-1 select-none whitespace-nowrap ${
                  filters.tripDays === 'ALL'
                    ? 'text-slate-400 cursor-not-allowed'
                    : 'text-slate-700 cursor-pointer'
                }`}
                title="선택한 일수에 +1일 일정까지 함께 표시합니다 (예: 3일 + +1일 = 3~4일)"
              >
                <input
                  type="checkbox"
                  checked={filters.tripDaysPlusOne}
                  disabled={filters.tripDays === 'ALL'}
                  onChange={(e) =>
                    onChangeFilters({
                      ...filters,
                      tripDaysPlusOne: e.target.checked,
                    })
                  }
                  className="w-3.5 h-3.5 accent-blue-700 rounded border-slate-300"
                />
                <span className="font-medium">+1일</span>
              </label>
              {activeDurationLabel && (
                <span className="text-[11px] font-medium text-blue-700 whitespace-nowrap tabular-nums">
                  ({activeDurationLabel})
                </span>
              )}
            </div>
          </div>
        )}

        {/* Grade filter, max price, verified toggle & sort */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            {(['ALL', 'S급', 'A급', 'B급', 'C급'] as const).map((g) => (
              <button
                key={g}
                onClick={() => onChangeFilters({ ...filters, gradeFilter: g })}
                className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                  filters.gradeFilter === g
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {g === 'ALL' ? '등급 전체' : g}
              </button>
            ))}
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 ml-2">
              <span>{filters.tripType === 'oneway' ? '편도 최대 가격:' : '왕복 최대 가격:'}</span>
              <select
                value={filters.maxPrice}
                onChange={(e) =>
                  onChangeFilters({ ...filters, maxPrice: Number(e.target.value) })
                }
                className="px-2 py-1 border border-slate-200 rounded-md bg-white text-xs font-mono tabular-nums"
              >
                {priceOptions.map((val) => {
                  const isDefault = val === activeSettingBudget;
                  const label =
                    val >= 1500000
                      ? '전체 가격'
                      : `${formatKrw(val)} 이하${isDefault ? ' (설정 기본값)' : ''}`;
                  return (
                    <option key={val} value={val}>
                      {label}
                    </option>
                  );
                })}
              </select>
            </label>

            <label
              className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-md border cursor-pointer select-none whitespace-nowrap ${
                filters.verifiedOnly
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800 font-medium'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
              title="Google Flights 실시간 조회로 잔여 좌석이 확인된 항공권만 표시합니다"
            >
              <input
                type="checkbox"
                checked={filters.verifiedOnly}
                onChange={(e) =>
                  onChangeFilters({
                    ...filters,
                    verifiedOnly: e.target.checked,
                  })
                }
                className="w-3.5 h-3.5 accent-emerald-700 rounded border-slate-300"
              />
              <span>실시간 좌석 확인됨만 ({verifiedMatchCount})</span>
            </label>

            <label
              className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-md border cursor-pointer select-none whitespace-nowrap ${
                filters.cardAssociatedOnly
                  ? 'bg-blue-50 border-blue-200 text-blue-800 font-medium'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
              title="등록하신 보유 카드와 할인·프로모션 혜택이 연관된 항공권만 표시합니다"
            >
              <input
                type="checkbox"
                checked={Boolean(filters.cardAssociatedOnly)}
                onChange={(e) =>
                  onChangeFilters({
                    ...filters,
                    cardAssociatedOnly: e.target.checked,
                  })
                }
                className="w-3.5 h-3.5 accent-blue-700 rounded border-slate-300"
              />
              <span>보유 카드 혜택 연관만 ({cardAssociatedMatchCount})</span>
            </label>

            <label
              className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-md border cursor-pointer select-none whitespace-nowrap ${
                filters.primeTimeOnly
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800 font-medium'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
              title="오전 출발·오후/저녁 귀국 알짜 일정 및 금요일 퇴근 후 출발 항공편만 표시합니다"
            >
              <input
                type="checkbox"
                checked={Boolean(filters.primeTimeOnly)}
                onChange={(e) =>
                  onChangeFilters({
                    ...filters,
                    primeTimeOnly: e.target.checked,
                  })
                }
                className="w-3.5 h-3.5 accent-emerald-700 rounded border-slate-300"
              />
              <span>알짜 시간대만 (오전출발/퇴근출발)</span>
            </label>

            <select
              value={filters.maxLeaveDays ?? 'ALL'}
              onChange={(e) => {
                const raw = e.target.value;
                onChangeFilters({
                  ...filters,
                  maxLeaveDays: raw === 'ALL' ? 'ALL' : (Number(raw) as 0 | 1 | 2),
                });
              }}
              aria-label="필요 연차 제한"
              className="px-2.5 py-1 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
            >
              <option value="ALL">연차 제한 없음</option>
              <option value="0">무연차(0일) 주말/공휴일</option>
              <option value="1">연차 1일 이하</option>
              <option value="2">연차 2일 이하</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
            <select
              value={filters.sortBy}
              onChange={(e) =>
                onChangeFilters({
                  ...filters,
                  sortBy: e.target.value as ExplorerFilterState['sortBy'],
                })
              }
              aria-label="정렬 기준"
              className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
            >
              <option value="listed">표시 최저가순</option>
              <option value="recommend">실속 추천순 (시간·연차·실결제)</option>
              <option value="realPay">실결제 예상가순</option>
              <option value="discount">평소 대비 할인율순</option>
              <option value="drop">최근 가격 하락순</option>
              <option value="date">출발일 빠른순</option>
            </select>
          </div>
        </div>

        {/* Excluded Countries Row */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2.5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              commitExcludeInput();
            }}
            className="flex items-center gap-1.5"
          >
            <div className="relative">
              <Ban className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={excludeInput}
                onChange={(e) => setExcludeInput(e.target.value)}
                placeholder="제외 국가 입력 (예: 중국, 마카오)"
                aria-label="제외 국가 입력"
                className="w-56 pl-8 pr-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
              />
            </div>
            <button
              type="submit"
              disabled={!excludeInput.trim()}
              className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 disabled:opacity-40 whitespace-nowrap"
            >
              제외 추가
            </button>
          </form>

          {excludeSuggestions.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {excludeSuggestions.slice(0, 4).map((c) => (
                <button
                  key={`sug-${c.code}`}
                  type="button"
                  onClick={() => commitExcludeInput(c.code)}
                  className="px-2 py-1 text-xs rounded-md bg-blue-50 text-blue-800 border border-blue-200 hover:bg-blue-100 whitespace-nowrap"
                >
                  {c.nameKo} ({c.code}) 제외 +
                </button>
              ))}
            </div>
          )}

          {Array.from(excludedCodeSet).length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-slate-500">제외 중인 국가:</span>
              {Array.from(excludedCodeSet).map((code) => {
                const c = countries.find((item) => item.code.toUpperCase() === code);
                return (
                  <button
                    key={`excl-${code}`}
                    type="button"
                    onClick={() => removeExcludedCountry(code)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md bg-rose-50 text-rose-800 border border-rose-200 hover:bg-rose-100 whitespace-nowrap"
                  >
                    <span>{c ? `${c.nameKo} (${code})` : code}</span>
                    <X className="w-3 h-3" />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Cache Freshness & Scan Status Strip */}
      <div className="bg-white border border-slate-200 rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-600">
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-800">
            <Clock className="w-3.5 h-3.5 text-slate-400" />
            <span>
              마지막 전체 탐색: {freshnessMeta.lastFullScanKst ?? '미실행'}
              {freshnessMeta.lastAnyScanKst &&
              freshnessMeta.lastAnyScanKst !== freshnessMeta.lastFullScanKst
                ? ` (최근 집중 추적 ${freshnessMeta.lastAnyScanKst})`
                : ''}
            </span>
          </span>
          {freshnessMeta.oldestCache && freshnessMeta.latestCache && (
            <span
              className={`font-mono ${
                freshnessMeta.oldestAgeDays !== null && freshnessMeta.oldestAgeDays >= 2
                  ? 'text-amber-800 font-medium'
                  : 'text-slate-500'
              }`}
            >
              Aviasales 캐시 기준일: {freshnessMeta.oldestCache} ~ {freshnessMeta.latestCache}
              {freshnessMeta.oldestAgeDays !== null && freshnessMeta.oldestAgeDays >= 2
                ? ` (최대 ${freshnessMeta.oldestAgeDays}일 경과 · 행 클릭 시 Google Flights 실시간 검증)`
                : ''}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => onRunScan('전체 탐색', filters.windowDays)}
          disabled={scanning}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
          <span>
            {scanning
              ? `${filters.windowDays}일 구간 스캔 중...`
              : `${filters.windowDays}일 구간 최신 캐시 재조회`}
          </span>
        </button>
      </div>

      {/* Prompt to run 180d scan when 180일 selected but stored offers don't reach > 95 days yet */}
      {filters.windowDays === 180 && freshnessMeta.maxDaysOut < 95 && (
        <div className="bg-blue-50 border border-blue-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-blue-900">
          <span>
            현재 저장된 항공편은 최대 출발 +{freshnessMeta.maxDaysOut}일 범위까지 수집되어 있습니다.
            <strong>180일 구간(1~6월 비수기)</strong> 데이터를 새로 불러오려면 우측 버튼을 눌러 스캔을 실행하세요.
          </span>
          <button
            type="button"
            onClick={() => onRunScan('전체 탐색', 180)}
            disabled={scanning}
            className="px-3 py-1.5 font-medium rounded-md bg-blue-700 text-white hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap"
          >
            {scanning ? '180일 스캔 중...' : '180일 전체 탐색 지금 실행'}
          </button>
        </div>
      )}

      {/* Stage 4: Short-Stay (2~5일) Weekday Combination Summary Strip */}
      {filters.tripType === 'roundtrip' && weekdayCombos.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-blue-700" />
                <span>단기 일정(2~5일) 출발·귀국 요일 조합 최저가 요약</span>
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                화·수·목 출발 → 금·토·일·월 귀국 등 단기 특가 요일 조합을 비교하고, 클릭해 해당 요일 조합만 바로 확인하세요.
              </p>
            </div>
            {filters.weekdayCombo !== 'ALL' && (
              <button
                type="button"
                onClick={() => onChangeFilters({ ...filters, weekdayCombo: 'ALL' })}
                className="px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                전체 요일 조합 보기
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {weekdayCombos.slice(0, 6).map((combo) => {
              const selected = filters.weekdayCombo === combo.comboKey;
              return (
                <button
                  key={combo.comboKey}
                  type="button"
                  onClick={() =>
                    onChangeFilters({
                      ...filters,
                      tripDurationPreset: 'short',
                      tripDays:
                        filters.tripDays !== 'ALL' && filters.tripDays <= 5
                          ? filters.tripDays
                          : 'ALL',
                      weekdayCombo: selected ? 'ALL' : combo.comboKey,
                      sortBy: 'listed',
                    })
                  }
                  className={`p-2.5 rounded-md border text-left transition-colors flex flex-col justify-between gap-1.5 ${
                    selected
                      ? 'bg-blue-50 border-blue-600 ring-1 ring-blue-600'
                      : 'bg-slate-50/70 border-slate-200 hover:border-blue-400 hover:bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-semibold text-slate-900 whitespace-nowrap">
                      {combo.comboLabel}
                    </span>
                    {combo.isCheapestOverall ? (
                      <span className="text-[10px] font-semibold text-emerald-700 whitespace-nowrap">
                        최저 추천
                      </span>
                    ) : combo.isMidweekSweetSpot ? (
                      <span className="text-[10px] font-medium text-blue-700 whitespace-nowrap">
                        가성비 추천
                      </span>
                    ) : null}
                  </div>
                  <div className="flex items-baseline justify-between gap-1">
                    <span className="text-sm font-bold font-mono text-slate-900 tabular-nums">
                      {formatKrw(combo.minListedPrice)}
                    </span>
                    <span className="text-[11px] text-slate-500 tabular-nums">
                      {combo.count}건
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-500 truncate">
                    {combo.bestOffer.departureAirport}→{combo.bestOffer.cityNameKo}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Stage 3: Guidance Banner when "실시간 좌석 확인됨만" has 0 or <= 3 results */}
      {filters.verifiedOnly && filteredOffers.length <= 3 && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="space-y-1 text-amber-950">
            <div className="flex items-center gap-1.5 font-semibold">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                현재 조건에서 실시간 좌석 확인됨은 <strong>{verifiedMatchCount}건</strong>이며,
                캐시 데이터 포함 시 총 <strong>{baseMatchedOffers.length}건</strong>(캐시 {cachedMatchCount}건)이 검색됩니다.
              </span>
            </div>
            <p className="text-amber-900">
              Google Flights 실시간 검증은 상세 창에서 개별 확인한 항공편에 순차 반영됩니다. 캐시 데이터를 포함해 조회한 뒤 원하는 노선을 클릭해 실시간 좌석을 확인하세요.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onChangeFilters({ ...filters, verifiedOnly: false })}
              className="px-3 py-1.5 font-medium rounded-md bg-slate-900 text-white hover:bg-slate-800 whitespace-nowrap"
            >
              캐시 데이터 포함 보기 ({baseMatchedOffers.length}건)
            </button>
            {(filters.tripDays !== 'ALL' || filters.tripDurationPreset !== 'ALL') && (
              <button
                type="button"
                onClick={() =>
                  onChangeFilters({
                    ...filters,
                    tripDurationPreset: 'ALL',
                    tripDays: 'ALL',
                    tripDaysPlusOne: false,
                    weekdayCombo: 'ALL',
                  })
                }
                className="px-2.5 py-1.5 font-medium rounded-md border border-amber-300 bg-white text-amber-900 hover:bg-amber-100 whitespace-nowrap"
              >
                일정 기간 조건 완화
              </button>
            )}
            {filters.maxPrice < 1500000 && (
              <button
                type="button"
                onClick={() => onChangeFilters({ ...filters, maxPrice: 1500000 })}
                className="px-2.5 py-1.5 font-medium rounded-md border border-amber-300 bg-white text-amber-900 hover:bg-amber-100 whitespace-nowrap"
              >
                최대 가격 조건 완화
              </button>
            )}
            {filters.windowDays < 180 && (
              <button
                type="button"
                onClick={() => onChangeFilters({ ...filters, windowDays: 180 })}
                className="px-2.5 py-1.5 font-medium rounded-md border border-amber-300 bg-white text-amber-900 hover:bg-amber-100 whitespace-nowrap"
              >
                탐색 기간 180일로 확장
              </button>
            )}
          </div>
        </div>
      )}

      {/* Results Count */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 px-1">
        <span>
          직항 · 출발 {minDays}일~{filters.windowDays}일
          {activeDurationLabel ? ` · ${activeDurationLabel}` : ''}
          {activeWeekdayLabel ? ` · ${activeWeekdayLabel}` : ''} 조건 충족 항공권{' '}
          <strong className="text-slate-900 tabular-nums">{filteredOffers.length}건</strong>
          {filteredMinListedPrice > 0 && (
            <span className="ml-2 font-mono text-blue-700">
              (검색 결과 최저가 {formatKrw(filteredMinListedPrice)})
            </span>
          )}
        </span>
        <span>
          할인율·등급은 동일 노선의 시즌(성수기/비수기)·체류기간 그룹 평균가를 우선 기준으로 산출합니다.
        </span>
      </div>

      {/* Data Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {filteredOffers.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <p className="text-sm font-medium text-slate-900">조건에 일치하는 직항 항공권이 없습니다.</p>
            <p className="text-xs text-slate-500">
              {filters.verifiedOnly && cachedMatchCount > 0
                ? `실시간 확인 필터로 숨겨진 캐시 항공권 ${cachedMatchCount}건이 있습니다. 캐시 데이터를 포함해 조회하거나 필터를 완화해 보세요.`
                : `경유편은 기본 제외되며 출발일 기준 ${minDays}일 이후 항공권만 표시됩니다. 일정 기간·최대 가격 또는 탐색 기간(180일)을 조정해 보세요.`}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {filters.verifiedOnly && cachedMatchCount > 0 && (
                <button
                  type="button"
                  onClick={() => onChangeFilters({ ...filters, verifiedOnly: false })}
                  className="px-4 py-2 text-xs font-medium bg-blue-700 text-white rounded-lg hover:bg-blue-800"
                >
                  캐시 데이터 포함 보기 ({baseMatchedOffers.length}건)
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  onChangeFilters({
                    ...filters,
                    airports: [],
                    countryCode: 'ALL',
                    cityCode: 'ALL',
                    airlineCode: 'ALL',
                    gradeFilter: 'ALL',
                    baggageFilter: 'all',
                    maxPrice: 1500000,
                    tripDurationPreset: 'ALL',
                    tripDays: 'ALL',
                    tripDaysPlusOne: false,
                    weekdayCombo: 'ALL',
                    verifiedOnly: false,
                    cardAssociatedOnly: false,
                    primeTimeOnly: false,
                    maxLeaveDays: 'ALL',
                    query: '',
                  })
                }
                className="px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800"
              >
                필터 초기화
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1220px] text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500 whitespace-nowrap">
                  <th className="py-3 px-4 min-w-[165px]">노선 (출발 → 도착)</th>
                  <th className="py-3 px-3 min-w-[235px]">가는편 · 오는편 일정</th>
                  <th className="py-3 px-3 min-w-[155px]">항공사 · 직항</th>
                  <th className="py-3 px-3 min-w-[145px]">수하물 조건</th>
                  <th className="py-3 px-3 min-w-[220px]">특가 등급 · 기준 근거</th>
                  <th className="py-3 px-3 min-w-[120px] text-right">표시 최저가</th>
                  <th className="py-3 px-3 min-w-[130px] text-right">실결제 예상가</th>
                  <th className="py-3 px-4 min-w-[92px] text-right">관리</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredOffers.map((offer) => {
                  const isWatched = watchedKeys.has(
                    `${offer.departureAirport}-${offer.arrivalCityCode}-${offer.tripType}`
                  );
                  const tripDays = getTripDurationDays(offer);
                  const outboundDayShift = offer.arrivalDate
                    ? diffDaysKst(offer.departureDate, offer.arrivalDate)
                    : 0;
                  const retArrDate = offer.returnArrivalDate ?? offer.returnDate;
                  const returnDayCrossed =
                    Boolean(offer.returnDepartureDate && retArrDate) &&
                    offer.returnDepartureDate !== retArrDate;
                  const diffFromSearchMin = Math.max(0, offer.listedPrice - filteredMinListedPrice);
                  const srcMeta = getBookingSourceMeta(
                    offer.bookingUrl,
                    offer.dataSource,
                    offer.isTestData
                  );
                  const cacheAgeDays = srcMeta.cacheDateText
                    ? Math.max(0, diffDaysKst(srcMeta.cacheDateText, todayKst))
                    : null;

                  return (
                    <tr
                      key={offer.id}
                      onClick={() => onSelectFlight(offer)}
                      className="hover:bg-slate-50 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4 min-w-[165px]">
                        <div className="font-semibold text-slate-900 whitespace-nowrap">
                          {offer.departureAirport} → {offer.cityNameKo} ({offer.arrivalAirportCode})
                        </div>
                        <div className="text-xs text-slate-500 whitespace-nowrap">
                          {offer.countryNameKo} · {offer.tripType === 'roundtrip' ? '왕복' : '편도'} ·{' '}
                          <span className="text-slate-600">{offer.seasonLabel}</span>
                        </div>
                        {offer.matchedPromoTitle && (
                          <div
                            className="mt-0.5 text-[11px] font-medium text-amber-700 truncate max-w-[230px]"
                            title={`행사 기사 연동: ${offer.matchedPromoTitle}`}
                          >
                            행사 연동 · {offer.matchedPromoTitle}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                        <div>
                          <span className="font-sans text-[11px] text-slate-400 mr-1">가는</span>
                          {offer.departureDate}{' '}
                          <span className="font-semibold text-slate-900">
                            {offer.departureTime}→{offer.arrivalTime}
                          </span>
                          {outboundDayShift !== 0 && (
                            <span className="ml-1 text-[11px] font-medium text-amber-700">
                              ({outboundDayShift > 0 ? `+${outboundDayShift}` : outboundDayShift}일)
                            </span>
                          )}
                        </div>
                        <div className="text-slate-700 mt-0.5">
                          {offer.tripType === 'roundtrip' && retArrDate ? (
                            <>
                              <span className="font-sans text-[11px] text-slate-400 mr-1">귀국</span>
                              {offer.returnDepartureTime ? (
                                <>
                                  {returnDayCrossed && offer.returnDepartureDate
                                    ? `${offer.returnDepartureDate.slice(5)} ${offer.returnDepartureTime}→${retArrDate.slice(5)} ${offer.returnArrivalTime ?? ''}`
                                    : `${offer.returnDepartureDate ?? retArrDate} `}
                                  {!returnDayCrossed && (
                                    <span className="font-semibold text-slate-900">
                                      {offer.returnDepartureTime}→{offer.returnArrivalTime ?? ''}
                                    </span>
                                  )}
                                </>
                              ) : (
                                <>
                                  <span>{retArrDate}</span>
                                  <span className="ml-1 text-[11px] text-amber-700 font-sans">
                                    (귀국 시간 미확인)
                                  </span>
                                </>
                              )}
                              {tripDays !== null && (
                                <span className="ml-1 font-semibold text-blue-700">
                                  ({tripDays}일)
                                </span>
                              )}
                            </>
                          ) : (
                            <span className="text-slate-400">편도 직항</span>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 font-sans text-[11px]">
                          <span
                            className={`font-medium ${
                              offer.scheduleTier === 'prime' || offer.scheduleTier === 'after_work'
                                ? 'text-emerald-700'
                                : offer.scheduleTier === 'off_peak'
                                ? 'text-amber-700'
                                : 'text-slate-600'
                            }`}
                          >
                            {offer.scheduleLabel}
                          </span>
                          <span className="text-slate-300">·</span>
                          <span
                            className={`font-medium ${
                              offer.requiredAnnualLeaveDays === 0
                                ? 'text-emerald-700'
                                : offer.requiredAnnualLeaveDays === 1
                                ? 'text-blue-700'
                                : 'text-slate-500'
                            }`}
                          >
                            연차 {offer.requiredAnnualLeaveDays}일
                          </span>
                          {offer.holidayNamesInTrip.length > 0 && (
                            <>
                              <span className="text-slate-300">·</span>
                              <span className="font-medium text-rose-700">
                                {offer.holidayNamesInTrip.join(', ')} 포함
                              </span>
                            </>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 min-w-[155px] text-xs">
                        <div className="font-medium text-slate-900 whitespace-nowrap">
                          {offer.airlineNameKo}
                        </div>
                        <div className="text-slate-500 font-mono whitespace-nowrap">
                          {offer.flightNumber}
                          {offer.returnFlightNumber ? ` / ${offer.returnFlightNumber}` : ''} · 직항
                        </div>
                        <div className="text-slate-400 font-mono whitespace-nowrap">
                          {formatDurationKo(offer.durationMinutes)}
                          {offer.returnDurationMinutes &&
                          offer.returnDurationMinutes !== offer.durationMinutes
                            ? ` / ${formatDurationKo(offer.returnDurationMinutes)}`
                            : ''}
                        </div>
                      </td>
                      <td className="py-3 px-3 min-w-[145px] text-xs text-slate-700 leading-snug">
                        <div>{offer.checkedBaggageSpec}</div>
                        {!offer.checkedBaggageIncluded && (
                          <div className="text-slate-400 tabular-nums whitespace-nowrap">
                            추가 +{formatKrw(offer.checkedBaggageFee)}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex flex-col items-start gap-1">
                          <div className="flex items-center gap-1.5">
                            <DealGradeTag
                              grade={offer.dealGrade}
                              discountRate={offer.discountRate}
                              fallbackLabel="노선/기간 표본 부족"
                              title={`기준 평균가 ${formatKrw(offer.effectiveBaselinePrice)} (${offer.baselineSourceLabel}) 대비 ${
                                offer.discountRate >= 0
                                  ? `-${offer.discountRate}%`
                                  : `+${Math.abs(offer.discountRate)}%`
                              } | 실결제 예상가 기준: ${offer.realPayDealGrade} (-${offer.realPayDiscountRate}%)`}
                            />
                            <ReliabilityLabel reliability={offer.reliability} />
                          </div>
                          <span className="text-[11px] text-slate-500 whitespace-nowrap">
                            기준: {offer.baselineSourceLabel}
                          </span>
                          {offer.availabilityStatus === '예약 가능 확인' ? (
                            <span className="text-[11px] font-medium text-emerald-700 whitespace-nowrap">
                              Google Flights 실시간 확인됨
                            </span>
                          ) : (
                            <span className="text-[11px] text-amber-700 whitespace-nowrap">
                              {srcMeta.provider === 'aviasales'
                                ? `Aviasales 캐시${srcMeta.cacheDateText ? ` (${srcMeta.cacheDateText.slice(5)}${cacheAgeDays !== null && cacheAgeDays > 0 ? ` · ${cacheAgeDays}일 전` : ''})` : ''} · 클릭 검증`
                                : '클릭해 실시간 좌석 확인'}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="font-semibold text-slate-900">
                          {formatKrw(offer.listedPrice)}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          평균 {formatKrw(offer.effectiveBaselinePrice)}
                        </div>
                        <div
                          className={`text-[11px] ${
                            diffFromSearchMin === 0 ? 'text-emerald-700 font-medium' : 'text-slate-400'
                          }`}
                        >
                          {diffFromSearchMin === 0
                            ? '검색 최저가'
                            : `최저가 대비 +${formatKrw(diffFromSearchMin)}`}
                        </div>
                      </td>
                      <td
                        className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap"
                        title={`실결제 예상가(${formatKrw(offer.realPay.estimatedFinalPrice)}) 기준 등급: ${offer.realPayDealGrade} (${
                          offer.realPayDiscountRate >= 0
                            ? `-${offer.realPayDiscountRate}%`
                            : `+${Math.abs(offer.realPayDiscountRate)}%`
                        })`}
                      >
                        <div className="font-bold text-blue-700">
                          {formatKrw(offer.realPay.estimatedFinalPrice)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {offer.realPay.verifiedCardDiscount > 0 ? (
                            <span className="text-emerald-700 font-medium">
                              보유 {offer.realPay.appliedCardName?.split(' ')[0]} -
                              {formatKrw(offer.realPay.verifiedCardDiscount)}
                            </span>
                          ) : offer.realPay.associatedCards.length > 0 ? (
                            <span
                              className="text-amber-700 font-medium"
                              title={offer.realPay.associatedCards
                                .map((c) => `${c.productName}: ${c.benefitSummary}`)
                                .join('\n')}
                            >
                              보유 {offer.realPay.associatedCards[0].issuer.replace('카드', '')} 연관
                              {offer.realPay.associatedCards.length > 1
                                ? ` 외 ${offer.realPay.associatedCards.length - 1}`
                                : ''}
                              {' · 조건체크 시 할인'}
                            </span>
                          ) : (
                            '연관 보유 카드 없음'
                          )}
                        </div>
                        {offer.realPayDealGrade !== '데이터 부족' && (
                          <div className="text-[11px] text-slate-500">
                            실결제 {offer.realPayDealGrade}
                            {offer.realPayDiscountRate > 0 ? ` (-${offer.realPayDiscountRate}%)` : ''}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          onClick={(e) => handleWatch(e, offer)}
                          disabled={isWatched || busyId === offer.id}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                            isWatched
                              ? 'bg-slate-100 text-slate-500 border-slate-200'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {isWatched ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              <span>추적중</span>
                            </>
                          ) : (
                            <>
                              <BookmarkPlus className="w-3.5 h-3.5" />
                              <span>추적</span>
                            </>
                          )}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
