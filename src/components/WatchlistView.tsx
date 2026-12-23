import {
  CalendarClock,
  CheckCircle2,
  Clock,
  ExternalLink,
  Plus,
  Radar,
  RefreshCw,
  Trash2,
  TrendingDown,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  City,
  Country,
  CustomRadarMode,
  CustomRadarRule,
  DepartureAirportCode,
  EnrichedFlightOffer,
  TripType,
  UserSettings,
  WatchlistItem,
} from '../types/flight';
import {
  addDaysKst,
  assessPriceTiming,
  buildFlightComparisonUrls,
  findBestOfferForRadar,
  findMatchingOffersForRadar,
  formatKrw,
  getFlightScheduleDisplay,
  getRadarEffectivePrice,
} from '../utils/flightCalc';
import { DealGradeTag } from './GradeBadge';

interface WatchlistViewProps {
  watchlist: WatchlistItem[];
  customRadars: CustomRadarRule[];
  offers: EnrichedFlightOffer[];
  cities: City[];
  countries: Country[];
  settings: UserSettings;
  todayKst: string;
  onAddWatchlistBatch: (
    items: Array<{
      departureAirport: DepartureAirportCode;
      cityCode: string;
      countryCode: string;
      tripType: TripType;
      includeBaggage: boolean;
      targetPriceKrw: number;
    }>,
    autoExpandLimit?: boolean
  ) => Promise<void>;
  onUpdateTargetPrice: (id: string, targetPriceKrw: number) => Promise<void>;
  onDeleteWatchlist: (id: string) => Promise<void>;
  onClearWatchlist: () => Promise<void>;
  onUpdateWatchlistMaxCount: (maxCount: number) => Promise<void>;
  onCreateRadar: (payload: Partial<CustomRadarRule>) => Promise<void>;
  onToggleRadar: (id: string, isActive: boolean) => Promise<void>;
  onUpdateRadarTarget: (id: string, targetPriceKrw: number) => Promise<void>;
  onDeleteRadar: (id: string) => Promise<void>;
  onCheckRadarNow: (id: string) => Promise<void>;
  onSelectFlight: (flight: EnrichedFlightOffer) => void;
}

const WATCHLIST_BUILDER_STORAGE_KEY = 'airradar_kr_watchlist_builder_v1';

interface WatchlistBuilderPrefs {
  selectedOrigins?: DepartureAirportCode[];
  selectedCities?: string[];
  tripType?: TripType;
  includeBaggage?: boolean;
  defaultTargetPrice?: string;
}

function readBuilderPrefs(): WatchlistBuilderPrefs | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(WATCHLIST_BUILDER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WatchlistBuilderPrefs;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function WatchlistView({
  watchlist,
  customRadars,
  offers,
  cities,
  countries,
  settings,
  todayKst,
  onAddWatchlistBatch,
  onUpdateTargetPrice,
  onDeleteWatchlist,
  onClearWatchlist,
  onUpdateWatchlistMaxCount,
  onCreateRadar,
  onToggleRadar,
  onUpdateRadarTarget,
  onDeleteRadar,
  onCheckRadarNow,
  onSelectFlight,
}: WatchlistViewProps) {
  const [selectedId, setSelectedId] = useState<string>(watchlist[0]?.id ?? '');
  const [historyDays, setHistoryDays] = useState<7 | 30 | 60>(30);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  // Stage 1 + 4: Custom Radar (Fixed-Date & Condition Radar) state
  const minDays = Math.max(10, settings.minDaysUntilDeparture);
  const minAllowedDate = addDaysKst(todayKst, minDays);
  const [selectedRadarId, setSelectedRadarId] = useState<string>(customRadars[0]?.id ?? '');
  const [radarMode, setRadarMode] = useState<CustomRadarMode>('fixed_date');
  const [radarName, setRadarName] = useState<string>('');
  const [radarOrigins, setRadarOrigins] = useState<DepartureAirportCode[]>(['CJJ', 'ICN']);
  const [radarCountry, setRadarCountry] = useState<string>('JP');
  const [radarCityCode, setRadarCityCode] = useState<string>('OSA');
  const [radarTripType, setRadarTripType] = useState<TripType>('roundtrip');
  const [fixedDepDate, setFixedDepDate] = useState<string>(() => addDaysKst(todayKst, Math.max(14, minDays + 4)));
  const [fixedRetDate, setFixedRetDate] = useState<string>(() => addDaysKst(todayKst, Math.max(17, minDays + 7)));
  const [radarWeekdays, setRadarWeekdays] = useState<number[]>([5, 6]);
  const [radarMinDays, setRadarMinDays] = useState<number>(2);
  const [radarMaxDays, setRadarMaxDays] = useState<number>(4);
  const [radarPrimeOnly, setRadarPrimeOnly] = useState<boolean>(true);
  const [radarMaxLeave, setRadarMaxLeave] = useState<string>('1');
  const [radarBaggage, setRadarBaggage] = useState<boolean>(true);
  const [radarTargetPrice, setRadarTargetPrice] = useState<string>('220000');
  const [radarSaving, setRadarSaving] = useState<boolean>(false);
  const [radarError, setRadarError] = useState<string | null>(null);
  const [checkingRadarId, setCheckingRadarId] = useState<string | null>(null);
  const [editingRadarId, setEditingRadarId] = useState<string | null>(null);
  const [editingRadarVal, setEditingRadarVal] = useState<string>('');
  const [radarHoverIdx, setRadarHoverIdx] = useState<number | null>(null);

  const initialPrefs = useMemo(() => readBuilderPrefs(), []);

  // Hybrid cross-matrix add state (multi origins x multi destinations)
  const [selectedOrigins, setSelectedOrigins] = useState<DepartureAirportCode[]>(() => {
    if (initialPrefs?.selectedOrigins && initialPrefs.selectedOrigins.length > 0) {
      return initialPrefs.selectedOrigins;
    }
    return settings.selectedAirports.length > 0
      ? settings.selectedAirports
      : ['ICN', 'GMP', 'CJJ', 'PUS'];
  });
  const [selectedCities, setSelectedCities] = useState<string[]>(() => {
    if (Array.isArray(initialPrefs?.selectedCities)) {
      return initialPrefs.selectedCities;
    }
    return ['TYO', 'OSA'];
  });
  const [countryFilter, setCountryFilter] = useState<string>('ALL');
  const [tripType, setTripType] = useState<TripType>(
    initialPrefs?.tripType ?? settings.defaultTripType ?? 'roundtrip'
  );
  const [includeBaggage, setIncludeBaggage] = useState<boolean>(
    initialPrefs?.includeBaggage ?? settings.requireCheckedBaggage ?? false
  );
  const [defaultTargetPrice, setDefaultTargetPrice] = useState<string>(
    initialPrefs?.defaultTargetPrice ?? '220000'
  );
  const [customTargets, setCustomTargets] = useState<Record<string, number>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  // Inline target price editing
  const [editingPriceId, setEditingPriceId] = useState<string | null>(null);
  const [editingPriceVal, setEditingPriceVal] = useState<string>('');
  const [maxCountDraft, setMaxCountDraft] = useState<string>(String(settings.watchlistMaxCount));

  useEffect(() => {
    setMaxCountDraft(String(settings.watchlistMaxCount));
  }, [settings.watchlistMaxCount]);

  useEffect(() => {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return;
      const payload: WatchlistBuilderPrefs = {
        selectedOrigins,
        selectedCities,
        tripType,
        includeBaggage,
        defaultTargetPrice,
      };
      window.localStorage.setItem(WATCHLIST_BUILDER_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage errors
    }
  }, [selectedOrigins, selectedCities, tripType, includeBaggage, defaultTargetPrice]);

  const commitMaxCount = async () => {
    const parsed = Math.min(
      50,
      Math.max(1, Math.round(Number(maxCountDraft) || settings.watchlistMaxCount))
    );
    setMaxCountDraft(String(parsed));
    if (parsed !== settings.watchlistMaxCount) {
      await onUpdateWatchlistMaxCount(parsed);
    }
  };

  const cityMap = useMemo(() => new Map(cities.map((c) => [c.code, c])), [cities]);
  const countryMap = useMemo(() => new Map(countries.map((c) => [c.code, c])), [countries]);

  const existingRouteKeys = useMemo(
    () => new Set(watchlist.map((w) => `${w.departureAirport}-${w.cityCode}-${w.tripType}`)),
    [watchlist]
  );

  const crossMatrix = useMemo(() => {
    const valid: Array<{
      key: string;
      departureAirport: DepartureAirportCode;
      city: City;
      countryName: string;
      alreadyRegistered: boolean;
      currentBestPrice: number | null;
      suggestedTarget: number;
    }> = [];
    const nonDirect: Array<{ departureAirport: DepartureAirportCode; city: City }> = [];

    const fallbackPrice = Math.max(30000, Number(defaultTargetPrice) || 220000);

    for (const ap of selectedOrigins) {
      for (const cCode of selectedCities) {
        const city = cityMap.get(cCode);
        if (!city) continue;
        if (!city.directAirportsFromKr.includes(ap)) {
          nonDirect.push({ departureAirport: ap, city });
          continue;
        }
        const key = `${ap}-${city.code}-${tripType}`;
        const matchingBest = offers
          .filter(
            (o) =>
              o.isDirect &&
              o.departureAirport === ap &&
              o.arrivalCityCode === city.code &&
              o.tripType === tripType
          )
          .sort((a, b) => a.listedPrice - b.listedPrice)[0];

        const bestPrice = matchingBest
          ? includeBaggage && !matchingBest.checkedBaggageIncluded
            ? matchingBest.listedPrice + matchingBest.checkedBaggageFee
            : matchingBest.listedPrice
          : null;

        const suggestedTarget = bestPrice
          ? Math.max(50000, Math.round((bestPrice * 0.92) / 5000) * 5000)
          : fallbackPrice;

        valid.push({
          key,
          departureAirport: ap,
          city,
          countryName: countryMap.get(city.countryCode)?.nameKo ?? city.countryCode,
          alreadyRegistered: existingRouteKeys.has(key),
          currentBestPrice: bestPrice,
          suggestedTarget,
        });
      }
    }

    return {
      valid,
      newValid: valid.filter((v) => !v.alreadyRegistered),
      nonDirect,
    };
  }, [
    selectedOrigins,
    selectedCities,
    cityMap,
    countryMap,
    tripType,
    offers,
    includeBaggage,
    defaultTargetPrice,
    existingRouteKeys,
  ]);

  const visibleCitiesForPicker = useMemo(() => {
    const excludedSet = new Set(
      (settings.excludedCountryCodes ?? []).map((c) => c.toUpperCase())
    );
    for (const country of countries) {
      if (!country.isActive) excludedSet.add(country.code.toUpperCase());
    }
    return cities.filter((c) => {
      if (excludedSet.has(c.countryCode.toUpperCase())) return false;
      if (countryFilter !== 'ALL' && c.countryCode !== countryFilter) return false;
      return true;
    });
  }, [cities, countries, countryFilter, settings.excludedCountryCodes]);

  const activeCountries = useMemo(() => {
    const excludedSet = new Set(
      (settings.excludedCountryCodes ?? []).map((c) => c.toUpperCase())
    );
    return countries.filter((c) => c.isActive && !excludedSet.has(c.code.toUpperCase()));
  }, [countries, settings.excludedCountryCodes]);

  const activeRadar = useMemo(
    () => customRadars.find((r) => r.id === selectedRadarId) ?? customRadars[0] ?? null,
    [customRadars, selectedRadarId]
  );

  const activeRadarMatches = useMemo(() => {
    if (!activeRadar) return [];
    return findMatchingOffersForRadar(offers, activeRadar, minDays);
  }, [activeRadar, offers, minDays]);

  const activeRadarMatch = activeRadarMatches[0] ?? null;

  const findRouteFallbackOffer = (radar: CustomRadarRule): EnrichedFlightOffer | null => {
    const candidates = offers
      .filter((o) => {
        if (!o.isDirect || o.availabilityStatus === '가격 확인 불가') return false;
        if (o.daysUntilDeparture < minDays) return false;
        if (o.tripType !== radar.tripType) return false;
        if (radar.origins.length > 0 && !radar.origins.includes(o.departureAirport)) return false;
        if (radar.cityCodes.length > 0 && !radar.cityCodes.includes(o.arrivalCityCode)) return false;
        if (
          radar.cityCodes.length === 0 &&
          radar.countryCodes.length > 0 &&
          !radar.countryCodes.includes(o.countryCode.toUpperCase())
        ) {
          return false;
        }
        return true;
      })
      .sort(
        (a, b) =>
          getRadarEffectivePrice(a, radar.includeBaggage) -
          getRadarEffectivePrice(b, radar.includeBaggage)
      );
    return candidates[0] ?? null;
  };

  const activeRadarRouteFallback = useMemo(() => {
    if (!activeRadar || activeRadarMatch) return null;
    return findRouteFallbackOffer(activeRadar);
  }, [activeRadar, activeRadarMatch, offers, minDays]);

  const activeRadarFixedComparisonUrls = useMemo(() => {
    if (!activeRadar || activeRadar.mode !== 'fixed_date' || !activeRadar.fixedDepartureDate) {
      return null;
    }
    const city = cityMap.get(activeRadar.cityCodes[0] ?? '');
    if (!city) return null;
    return buildFlightComparisonUrls({
      departureAirport: activeRadar.origins[0] ?? 'CJJ',
      arrivalAirportCode: city.airportCode,
      tripType: activeRadar.tripType,
      departureDate: activeRadar.fixedDepartureDate,
      returnDepartureDate: activeRadar.fixedReturnDate,
      returnDate: activeRadar.fixedReturnDate,
    });
  }, [activeRadar, cityMap]);

  const activeRadarPrice = useMemo(() => {
    if (!activeRadar) return 0;
    if (activeRadarMatch) {
      return getRadarEffectivePrice(activeRadarMatch, activeRadar.includeBaggage);
    }
    return activeRadar.lastMatchedPriceKrw ?? 0;
  }, [activeRadar, activeRadarMatch]);

  const activeRadarTiming = useMemo(() => {
    if (!activeRadar || activeRadarPrice <= 0) return null;
    const history = activeRadar.priceHistory ?? [];
    return assessPriceTiming(history, activeRadarPrice, activeRadar.targetPriceKrw);
  }, [activeRadar, activeRadarPrice]);

  const radarChartStats = useMemo(() => {
    if (!activeRadar) return null;
    const pts = activeRadar.priceHistory ?? [];
    if (pts.length === 0) return null;
    const prices = pts.map((p) => p.priceKrw).concat(activeRadar.targetPriceKrw);
    const min = Math.floor((Math.min(...prices) * 0.94) / 10000) * 10000;
    const max = Math.ceil((Math.max(...prices) * 1.04) / 10000) * 10000;
    const span = Math.max(10000, max - min);
    const w = 640;
    const h = 170;
    const padL = 54;
    const padR = 16;
    const padT = 14;
    const padB = 24;
    const coords = pts.map((p, idx) => {
      const x =
        padL +
        (pts.length === 1 ? (w - padL - padR) / 2 : (idx / (pts.length - 1)) * (w - padL - padR));
      const y = padT + ((max - p.priceKrw) / span) * (h - padT - padB);
      return { ...p, x, y };
    });
    const targetY = padT + ((max - activeRadar.targetPriceKrw) / span) * (h - padT - padB);
    return { w, h, padL, padR, padT, padB, min, max, coords, targetY };
  }, [activeRadar]);

  const handleRadarSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRadarError(null);
    const targetVal = Math.max(30000, Number(radarTargetPrice) || 220000);

    if (radarMode === 'fixed_date') {
      if (!fixedDepDate || fixedDepDate < minAllowedDate) {
        setRadarError(`고정 일정 출발일은 ${minAllowedDate} 이후여야 합니다.`);
        return;
      }
      if (radarTripType === 'roundtrip' && fixedRetDate && fixedRetDate < fixedDepDate) {
        setRadarError('귀국일은 출발일 이후 날짜여야 합니다.');
        return;
      }
      const city = cityMap.get(radarCityCode);
      if (!city) {
        setRadarError('도착 도시를 선택하세요.');
        return;
      }
      const origin = radarOrigins[0] ?? 'ICN';
      if (!city.directAirportsFromKr.includes(origin)) {
        setRadarError(`${origin} 출발 → ${city.nameKo} 직항 노선이 없습니다.`);
        return;
      }
      const autoName =
        radarName.trim() ||
        `${origin}→${city.nameKo} (${fixedDepDate.slice(5)}${
          radarTripType === 'roundtrip' && fixedRetDate ? `~${fixedRetDate.slice(5)}` : ''
        })`;
      setRadarSaving(true);
      try {
        await onCreateRadar({
          name: autoName,
          mode: 'fixed_date',
          origins: [origin],
          countryCodes: [city.countryCode],
          cityCodes: [city.code],
          tripType: radarTripType,
          fixedDepartureDate: fixedDepDate,
          fixedReturnDate: radarTripType === 'roundtrip' ? fixedRetDate : undefined,
          includeBaggage: radarBaggage,
          targetPriceKrw: targetVal,
          isActive: true,
        });
        setRadarName('');
      } catch (err) {
        setRadarError(err instanceof Error ? err.message : '등록 실패');
      } finally {
        setRadarSaving(false);
      }
      return;
    }

    const countryName =
      radarCountry === 'ALL' ? '전체 국가' : countryMap.get(radarCountry)?.nameKo ?? radarCountry;
    const autoName =
      radarName.trim() ||
      `${countryName} ${radarMinDays}~${radarMaxDays}일 ${radarPrimeOnly ? '알짜' : ''} 특가`;
    setRadarSaving(true);
    try {
      await onCreateRadar({
        name: autoName,
        mode: 'condition',
        origins: radarOrigins.length > 0 ? radarOrigins : ['ICN', 'GMP', 'CJJ', 'PUS'],
        countryCodes: radarCountry === 'ALL' ? [] : [radarCountry],
        cityCodes: [],
        tripType: 'roundtrip',
        departureWeekdays: radarWeekdays.length > 0 ? radarWeekdays : undefined,
        minTripDays: radarMinDays,
        maxTripDays: radarMaxDays,
        primeTimeOnly: radarPrimeOnly,
        maxAnnualLeaveDays: radarMaxLeave === 'ALL' ? undefined : Number(radarMaxLeave),
        includeBaggage: radarBaggage,
        targetPriceKrw: targetVal,
        isActive: true,
      });
      setRadarName('');
    } catch (err) {
      setRadarError(err instanceof Error ? err.message : '등록 실패');
    } finally {
      setRadarSaving(false);
    }
  };

  const enrichedItems = useMemo(() => {
    return watchlist.map((item) => {
      const matching = offers
        .filter(
          (o) =>
            o.isDirect &&
            o.departureAirport === item.departureAirport &&
            o.arrivalCityCode === item.cityCode &&
            o.tripType === item.tripType &&
            o.daysUntilDeparture >= minDays
        )
        .sort((a, b) => a.listedPrice - b.listedPrice);

      const best = matching[0] ?? null;
      const effectivePrice = best
        ? item.includeBaggage && !best.checkedBaggageIncluded
          ? best.listedPrice + best.checkedBaggageFee
          : best.listedPrice
        : null;

      const history = best?.priceHistory ?? [];
      const h7 = history.length >= 7 ? history[history.length - 7].priceKrw : null;
      const h30 = history.length >= 30 ? history[history.length - 30].priceKrw : history[0]?.priceKrw ?? null;
      const diff7d = best && h7 ? best.listedPrice - h7 : null;
      const diff30d = best && h30 ? best.listedPrice - h30 : null;
      const targetReached = effectivePrice !== null && effectivePrice <= item.targetPriceKrw;

      return {
        item,
        city: cityMap.get(item.cityCode),
        country: countryMap.get(item.countryCode),
        best,
        effectivePrice,
        diff7d,
        diff30d,
        targetReached,
      };
    });
  }, [watchlist, offers, cityMap, countryMap]);

  const activeEntry =
    enrichedItems.find((e) => e.item.id === selectedId) ?? enrichedItems[0] ?? null;

  const chartPoints = useMemo(() => {
    if (!activeEntry?.best) return [];
    const pts = activeEntry.best.priceHistory;
    return pts.slice(-historyDays);
  }, [activeEntry, historyDays]);

  const submitBatch = async (autoExpandLimit = false) => {
    setErrorMsg(null);
    if (crossMatrix.newValid.length === 0) return;
    setSubmitting(true);
    try {
      await onAddWatchlistBatch(
        crossMatrix.newValid.map((row) => ({
          departureAirport: row.departureAirport,
          cityCode: row.city.code,
          countryCode: row.city.countryCode,
          tripType,
          includeBaggage,
          targetPriceKrw: Math.max(
            30000,
            customTargets[row.key] ?? row.suggestedTarget
          ),
        })),
        autoExpandLimit
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '등록 중 오류가 발생했습니다.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitBatch(false);
  };

  // SVG chart dimensions
  const CW = 680;
  const CH = 220;
  const PAD_L = 58;
  const PAD_R = 16;
  const PAD_T = 16;
  const PAD_B = 28;

  const chartStats = useMemo(() => {
    if (chartPoints.length === 0) return null;
    const prices = chartPoints.map((p) => p.priceKrw);
    if (activeEntry) prices.push(activeEntry.item.targetPriceKrw);
    const min = Math.floor((Math.min(...prices) * 0.94) / 10000) * 10000;
    const max = Math.ceil((Math.max(...prices) * 1.04) / 10000) * 10000;
    const span = Math.max(10000, max - min);

    const coords = chartPoints.map((p, idx) => {
      const x =
        PAD_L +
        (chartPoints.length === 1
          ? (CW - PAD_L - PAD_R) / 2
          : (idx / (chartPoints.length - 1)) * (CW - PAD_L - PAD_R));
      const y = PAD_T + ((max - p.priceKrw) / span) * (CH - PAD_T - PAD_B);
      return { ...p, x, y };
    });

    const targetY = activeEntry
      ? PAD_T + ((max - activeEntry.item.targetPriceKrw) / span) * (CH - PAD_T - PAD_B)
      : null;

    return { min, max, coords, targetY };
  }, [chartPoints, activeEntry]);

  return (
    <div className="space-y-6">
      {/* Stage 1 + 4: Specific Fixed-Date & Custom Condition Radar */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Radar className="w-4 h-4 text-blue-700" />
              <span>내 조건 · 특정 날짜 맞춤 레이더 ({customRadars.length}개)</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              특정 출발~귀국 날짜만 정밀 추적하거나, 요일·일정·알짜 시간대·연차 일수 조건에 맞는 특가가 떴을 때 알림과 가격 추이를 기록합니다.
            </p>
          </div>

          <div className="inline-flex p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setRadarMode('fixed_date')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                radarMode === 'fixed_date' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              특정 날짜 고정 추적
            </button>
            <button
              type="button"
              onClick={() => setRadarMode('condition')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                radarMode === 'condition' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              내 조건 맞춤 레이더
            </button>
          </div>
        </div>

        <form onSubmit={handleRadarSubmit} className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-4">
          {radarMode === 'fixed_date' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
              <label className="text-xs text-slate-600">
                <span className="block mb-1 font-medium">출발 공항</span>
                <select
                  value={radarOrigins[0] ?? 'CJJ'}
                  onChange={(e) => setRadarOrigins([e.target.value as DepartureAirportCode])}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-md"
                >
                  <option value="CJJ">청주 (CJJ)</option>
                  <option value="ICN">인천 (ICN)</option>
                  <option value="GMP">김포 (GMP)</option>
                  <option value="PUS">김해 (PUS)</option>
                </select>
              </label>

              <label className="text-xs text-slate-600">
                <span className="block mb-1 font-medium">도착 도시 (직항)</span>
                <select
                  value={radarCityCode}
                  onChange={(e) => setRadarCityCode(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-md"
                >
                  {cities
                    .filter((c) => {
                      const ap = radarOrigins[0] ?? 'CJJ';
                      return (
                        c.directAirportsFromKr.includes(ap) &&
                        !(settings.excludedCountryCodes ?? []).includes(c.countryCode)
                      );
                    })
                    .map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.nameKo} ({c.airportCode})
                      </option>
                    ))}
                </select>
              </label>

              <label className="text-xs text-slate-600">
                <span className="block mb-1 font-medium">출국일 ({minAllowedDate}~)</span>
                <input
                  type="date"
                  min={minAllowedDate}
                  value={fixedDepDate}
                  onChange={(e) => setFixedDepDate(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs font-mono bg-white border border-slate-200 rounded-md"
                />
              </label>

              <label className="text-xs text-slate-600">
                <span className="block mb-1 font-medium">귀국일 (한국 도착)</span>
                <input
                  type="date"
                  min={fixedDepDate || minAllowedDate}
                  disabled={radarTripType === 'oneway'}
                  value={fixedRetDate}
                  onChange={(e) => setFixedRetDate(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs font-mono bg-white border border-slate-200 rounded-md disabled:opacity-50"
                />
              </label>

              <label className="text-xs text-slate-600">
                <span className="block mb-1 font-medium">목표가 (원 이하 알림)</span>
                <input
                  type="number"
                  step={10000}
                  min={30000}
                  value={radarTargetPrice}
                  onChange={(e) => setRadarTargetPrice(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-md"
                />
              </label>

              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={radarSaving}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium bg-blue-700 text-white rounded-md hover:bg-blue-800 whitespace-nowrap disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{radarSaving ? '저장 중...' : '이 날짜 추적'}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
                <label className="text-xs text-slate-600 lg:col-span-2">
                  <span className="block mb-1 font-medium">레이더 이름 (선택)</span>
                  <input
                    type="text"
                    value={radarName}
                    onChange={(e) => setRadarName(e.target.value)}
                    placeholder="예: 금·토 출발 2~4일 알짜 일본 특가"
                    className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-md"
                  />
                </label>

                <label className="text-xs text-slate-600">
                  <span className="block mb-1 font-medium">희망 국가</span>
                  <select
                    value={radarCountry}
                    onChange={(e) => setRadarCountry(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-md"
                  >
                    <option value="ALL">제외국 외 전체</option>
                    {activeCountries.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.nameKo} ({c.code})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="text-xs text-slate-600">
                  <span className="block mb-1 font-medium">최대 연차 일수</span>
                  <select
                    value={radarMaxLeave}
                    onChange={(e) => setRadarMaxLeave(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-md"
                  >
                    <option value="ALL">연차 제한 없음</option>
                    <option value="0">무연차 (0일·주말/공휴일)</option>
                    <option value="1">연차 1일 이하</option>
                    <option value="2">연차 2일 이하</option>
                  </select>
                </label>

                <label className="text-xs text-slate-600">
                  <span className="block mb-1 font-medium">목표가 (원 이하 알림)</span>
                  <input
                    type="number"
                    step={10000}
                    min={30000}
                    value={radarTargetPrice}
                    onChange={(e) => setRadarTargetPrice(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-md"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <div className="flex items-center gap-1">
                    <span className="text-slate-500 mr-1">출발공항:</span>
                    {(['ICN', 'GMP', 'CJJ', 'PUS'] as DepartureAirportCode[]).map((ap) => {
                      const on = radarOrigins.includes(ap);
                      return (
                        <button
                          key={`ro-${ap}`}
                          type="button"
                          onClick={() =>
                            setRadarOrigins((prev) =>
                              prev.includes(ap)
                                ? prev.length > 1
                                  ? prev.filter((x) => x !== ap)
                                  : prev
                                : [...prev, ap]
                            )
                          }
                          className={`px-2 py-1 rounded border text-[11px] font-medium ${
                            on
                              ? 'bg-blue-700 text-white border-blue-700'
                              : 'bg-white text-slate-600 border-slate-200'
                          }`}
                        >
                          {ap}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-1">
                    <span className="text-slate-500 mr-1">출발요일:</span>
                    {(['일', '월', '화', '수', '목', '금', '토'] as const).map((dayLabel, idx) => {
                      const on = radarWeekdays.includes(idx);
                      return (
                        <button
                          key={`rw-${idx}`}
                          type="button"
                          onClick={() =>
                            setRadarWeekdays((prev) =>
                              prev.includes(idx) ? prev.filter((d) => d !== idx) : [...prev, idx]
                            )
                          }
                          className={`w-6 h-6 rounded border text-[11px] font-medium ${
                            on
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-600 border-slate-200'
                          }`}
                        >
                          {dayLabel}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-1.5 text-slate-600">
                    <span>일정</span>
                    <input
                      type="number"
                      min={2}
                      max={30}
                      value={radarMinDays}
                      onChange={(e) => setRadarMinDays(Math.max(2, Number(e.target.value) || 2))}
                      className="w-12 px-1.5 py-1 border border-slate-200 rounded bg-white text-center font-mono"
                    />
                    <span>~</span>
                    <input
                      type="number"
                      min={radarMinDays}
                      max={60}
                      value={radarMaxDays}
                      onChange={(e) => setRadarMaxDays(Math.max(radarMinDays, Number(e.target.value) || radarMinDays))}
                      className="w-12 px-1.5 py-1 border border-slate-200 rounded bg-white text-center font-mono"
                    />
                    <span>일</span>
                  </div>

                  <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700">
                    <input
                      type="checkbox"
                      checked={radarPrimeOnly}
                      onChange={(e) => setRadarPrimeOnly(e.target.checked)}
                      className="rounded border-slate-300 text-blue-700"
                    />
                    <span>알짜 시간대만</span>
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={radarSaving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-blue-700 text-white rounded-md hover:bg-blue-800 whitespace-nowrap disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{radarSaving ? '등록 중...' : '맞춤 레이더 등록'}</span>
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 text-xs text-slate-600">
            <div className="flex flex-wrap items-center gap-4">
              {radarMode === 'fixed_date' && (
                <div className="flex items-center gap-2">
                  <span>여정:</span>
                  <button
                    type="button"
                    onClick={() => setRadarTripType('roundtrip')}
                    className={`px-2 py-0.5 rounded border ${
                      radarTripType === 'roundtrip'
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200'
                    }`}
                  >
                    왕복
                  </button>
                  <button
                    type="button"
                    onClick={() => setRadarTripType('oneway')}
                    className={`px-2 py-0.5 rounded border ${
                      radarTripType === 'oneway'
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200'
                    }`}
                  >
                    편도
                  </button>
                </div>
              )}
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={radarBaggage}
                  onChange={(e) => setRadarBaggage(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700"
                />
                <span>위탁수하물 포함 실체감가 기준 추적</span>
              </label>
            </div>
            <span className="text-[11px] text-slate-500">
              고정 날짜 점검 시 Google Flights 실시간 좌석 조회도 함께 시도합니다.
            </span>
          </div>

          {radarError && (
            <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded px-3 py-2">
              {radarError}
            </p>
          )}
        </form>

        {/* Saved Radars List + Stage 4 Price History & Buy Timing Advisor */}
        {customRadars.length > 0 && (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            <div className="xl:col-span-6 divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
              {customRadars.map((radar) => {
                const matched = findBestOfferForRadar(offers, radar, minDays);
                const routeFallback = matched ? null : findRouteFallbackOffer(radar);
                const effPrice = matched
                  ? getRadarEffectivePrice(matched, radar.includeBaggage)
                  : null;
                const hit = effPrice !== null && effPrice <= radar.targetPriceKrw;
                const isSel = activeRadar?.id === radar.id;
                const isChecking = checkingRadarId === radar.id;
                const isEd = editingRadarId === radar.id;

                return (
                  <div
                    key={radar.id}
                    onClick={() => setSelectedRadarId(radar.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') setSelectedRadarId(radar.id);
                    }}
                    className={`p-4 cursor-pointer transition-colors space-y-2 ${
                      isSel ? 'bg-blue-50/50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-semibold text-blue-700">
                            {radar.mode === 'fixed_date' ? '고정 일정' : '조건 레이더'}
                          </span>
                          <h3 className="text-sm font-semibold text-slate-900 truncate">
                            {radar.name}
                          </h3>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                          {radar.mode === 'fixed_date'
                            ? `${radar.origins.join('/')} → ${radar.cityCodes.join('/')} · ${radar.fixedDepartureDate}${
                                radar.fixedReturnDate ? ` ~ ${radar.fixedReturnDate}` : ' (편도)'
                              }`
                            : `${radar.origins.join('/')} · ${
                                radar.countryCodes.length ? radar.countryCodes.join(',') : '전체국'
                              } · ${radar.minTripDays ?? 2}~${radar.maxTripDays ?? 5}일${
                                radar.primeTimeOnly ? ' · 알짜시간' : ''
                              }${
                                typeof radar.maxAnnualLeaveDays === 'number'
                                  ? ` · 연차 ${radar.maxAnnualLeaveDays}일 이하`
                                  : ''
                              }`}
                        </p>
                      </div>

                      <div
                        className="flex items-center gap-1 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {matched ? (
                          <button
                            type="button"
                            onClick={() => onSelectFlight(matched)}
                            className="px-2 py-1 text-[11px] font-semibold rounded border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 whitespace-nowrap"
                          >
                            상세 보기
                          </button>
                        ) : routeFallback ? (
                          <button
                            type="button"
                            onClick={() => onSelectFlight(routeFallback)}
                            className="px-2 py-1 text-[11px] font-medium rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                            title="해당 노선의 다른 날짜 최저가 상세 확인"
                          >
                            다른날짜 보기
                          </button>
                        ) : null}
                        <button
                          type="button"
                          disabled={isChecking}
                          onClick={async () => {
                            setCheckingRadarId(radar.id);
                            try {
                              await onCheckRadarNow(radar.id);
                            } finally {
                              setCheckingRadarId(null);
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap"
                        >
                          <RefreshCw className={`w-3 h-3 ${isChecking ? 'animate-spin' : ''}`} />
                          <span>지금 점검</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleRadar(radar.id, !radar.isActive)}
                          className={`px-2 py-1 text-[11px] font-medium rounded border ${
                            radar.isActive
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                              : 'border-slate-200 bg-slate-100 text-slate-500'
                          }`}
                        >
                          {radar.isActive ? '추적중' : '일시정지'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteRadar(radar.id)}
                          className="p-1 text-slate-400 hover:text-rose-600"
                          aria-label="레이더 삭제"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="font-mono tabular-nums">
                        {matched && effPrice !== null ? (
                          <>
                            <span className="text-slate-500 font-sans">현재 포착가: </span>
                            <span className={`font-bold ${hit ? 'text-emerald-700' : 'text-slate-900'}`}>
                              {formatKrw(effPrice)}
                            </span>
                            <span className="ml-2 text-[11px] font-sans text-slate-500">
                              {(() => {
                                const s = getFlightScheduleDisplay(matched);
                                return `(가는 ${s.outboundSummary}${
                                  s.isRoundtrip && s.returnSummary ? ` · 귀국 ${s.returnSummary}` : ''
                                } · ${matched.airlineNameKo} · ${matched.scheduleLabel} · 연차 ${matched.requiredAnnualLeaveDays}일)`;
                              })()}
                            </span>
                          </>
                        ) : (
                          <>
                            <span className="text-amber-700 font-sans font-medium">
                              정확한 조건 일치 캐시 없음
                            </span>
                            {radar.lastMatchedPriceKrw && (
                              <span className="ml-1.5 text-[11px] text-slate-500 font-sans">
                                (이전 기록 {formatKrw(radar.lastMatchedPriceKrw)})
                              </span>
                            )}
                          </>
                        )}
                      </div>

                      <div
                        className="flex items-center gap-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <span className="text-slate-500">목표:</span>
                        {isEd ? (
                          <form
                            onSubmit={async (e) => {
                              e.preventDefault();
                              await onUpdateRadarTarget(
                                radar.id,
                                Math.max(30000, Number(editingRadarVal) || radar.targetPriceKrw)
                              );
                              setEditingRadarId(null);
                            }}
                            className="inline-flex items-center gap-1"
                          >
                            <input
                              type="number"
                              value={editingRadarVal}
                              onChange={(e) => setEditingRadarVal(e.target.value)}
                              className="w-24 px-1.5 py-0.5 text-xs font-mono border border-blue-500 rounded bg-white"
                            />
                            <button
                              type="submit"
                              className="px-2 py-0.5 bg-blue-700 text-white rounded text-[11px]"
                            >
                              저장
                            </button>
                          </form>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingRadarId(radar.id);
                              setEditingRadarVal(String(radar.targetPriceKrw));
                            }}
                            className="font-mono font-semibold text-blue-700 hover:underline tabular-nums"
                          >
                            {formatKrw(radar.targetPriceKrw)}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Stage 4: Selected Radar Price History & Buy Timing Advisor */}
            <div className="xl:col-span-6 border border-slate-200 rounded-lg p-5 space-y-4 bg-slate-50/40">
              {activeRadar ? (
                <>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-700">
                        <TrendingDown className="w-3.5 h-3.5" />
                        <span>특정 일정 가격 추이 & 지금 살 타이밍 판단</span>
                      </div>
                      <h3 className="text-base font-semibold text-slate-900 mt-0.5">
                        {activeRadar.name}
                      </h3>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {activeRadarMatch ? (
                        <button
                          type="button"
                          onClick={() => onSelectFlight(activeRadarMatch)}
                          className="px-3 py-1.5 text-xs font-semibold rounded-md bg-blue-700 text-white hover:bg-blue-800 whitespace-nowrap"
                        >
                          현재 포착편 상세/예약 보기
                        </button>
                      ) : activeRadarRouteFallback ? (
                        <button
                          type="button"
                          onClick={() => onSelectFlight(activeRadarRouteFallback)}
                          className="px-3 py-1.5 text-xs font-medium rounded-md bg-white border border-slate-300 text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                        >
                          같은 노선 최저가 보기 ({formatKrw(getRadarEffectivePrice(activeRadarRouteFallback, activeRadar.includeBaggage))})
                        </button>
                      ) : null}
                    </div>
                  </div>

                  {/* Direct Matched Flight List or Exact-Date Fallback Action */}
                  {activeRadarMatches.length > 0 ? (
                    <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
                      <div className="px-3.5 py-2 bg-slate-50 text-[11px] font-semibold text-slate-600 flex items-center justify-between">
                        <span>이 레이더 조건 일치 항공편 ({activeRadarMatches.length}건 중 상위)</span>
                        <span className="font-normal text-slate-500">행을 클릭하면 상세·예약 창이 열립니다</span>
                      </div>
                      {activeRadarMatches.slice(0, 4).map((m) => {
                        const mPrice = getRadarEffectivePrice(m, activeRadar.includeBaggage);
                        const sched = getFlightScheduleDisplay(m);
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => onSelectFlight(m)}
                            className="w-full px-3.5 py-2.5 text-left hover:bg-blue-50/50 transition-colors flex items-center justify-between gap-3 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900 truncate">
                                {m.departureAirport} → {m.cityNameKo} · {m.airlineNameKo} ({m.flightNumber}
                                {m.returnFlightNumber ? ` / ${m.returnFlightNumber}` : ''})
                              </div>
                              <div className="text-[11px] text-slate-600 font-mono tabular-nums mt-0.5 space-y-0.5">
                                <div>
                                  가는 {sched.outboundSummary}
                                  {sched.isRoundtrip && sched.returnSummary
                                    ? ` · 귀국 ${sched.returnSummary}`
                                    : ' (편도)'}
                                </div>
                                <div className="font-sans text-slate-500">
                                  {m.scheduleLabel} · 연차 {m.requiredAnnualLeaveDays}일
                                </div>
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className="font-mono font-bold text-blue-700 tabular-nums">
                                {formatKrw(mPrice)}
                              </div>
                              <div className="text-[10px] text-slate-500">
                                상세·비교 →
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="bg-amber-50/60 border border-amber-200 rounded-lg p-3.5 space-y-2.5 text-xs">
                      <p className="text-amber-950 leading-relaxed">
                        현재 수집된 캐시 항공권 중 설정된 조건과 정확히 일치하는 항공편이 없습니다.{' '}
                        <strong>[지금 점검]</strong>을 눌러 Google Flights 실시간 좌석을 조회하거나, 같은 노선의 다른 날짜 최저가 및 외부 비교 링크로 바로 확인하세요.
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={checkingRadarId === activeRadar.id}
                          onClick={async () => {
                            setCheckingRadarId(activeRadar.id);
                            try {
                              await onCheckRadarNow(activeRadar.id);
                            } finally {
                              setCheckingRadarId(null);
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 font-medium rounded bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50"
                        >
                          <RefreshCw className={`w-3 h-3 ${checkingRadarId === activeRadar.id ? 'animate-spin' : ''}`} />
                          <span>지금 실시간 점검</span>
                        </button>
                        {activeRadarFixedComparisonUrls && (
                          <>
                            <a
                              href={activeRadarFixedComparisonUrls.naverFlightsUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 font-medium rounded border border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-50"
                            >
                              <span>네이버 항공권 확인</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                            <a
                              href={activeRadarFixedComparisonUrls.skyscannerUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 font-medium rounded border border-sky-300 bg-white text-sky-800 hover:bg-sky-50"
                            >
                              <span>스카이스캐너 확인</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </>
                        )}
                      </div>
                    </div>
                  )}

                  {activeRadarTiming && (
                    <div
                      className={`p-3.5 rounded-lg border text-xs space-y-1 ${
                        activeRadarTiming.verdictTone === 'buy'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                          : activeRadarTiming.verdictTone === 'watch'
                            ? 'bg-blue-50 border-blue-200 text-blue-950'
                            : 'bg-white border-slate-200 text-slate-800'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold flex items-center gap-1.5">
                          <CalendarClock className="w-3.5 h-3.5" />
                          <span>{activeRadarTiming.verdictTitle}</span>
                        </span>
                        <span className="font-mono text-[11px] tabular-nums">
                          최저 {formatKrw(activeRadarTiming.minPrice)} · 평균 {formatKrw(activeRadarTiming.avgPrice)} · 최고 {formatKrw(activeRadarTiming.maxPrice)}
                        </span>
                      </div>
                      <p className="text-slate-600">{activeRadarTiming.verdictDetail}</p>
                    </div>
                  )}

                  {radarChartStats ? (
                    <div className="bg-white border border-slate-200 rounded-lg p-3">
                      <svg viewBox={`0 0 ${radarChartStats.w} ${radarChartStats.h}`} className="w-full h-auto">
                        {[0, 0.5, 1].map((t) => {
                          const val = Math.round(
                            radarChartStats.min + (radarChartStats.max - radarChartStats.min) * (1 - t)
                          );
                          const y = radarChartStats.padT + t * (radarChartStats.h - radarChartStats.padT - radarChartStats.padB);
                          return (
                            <g key={`rg-${t}`}>
                              <line
                                x1={radarChartStats.padL}
                                y1={y}
                                x2={radarChartStats.w - radarChartStats.padR}
                                y2={y}
                                stroke="#E2E8F0"
                                strokeWidth={1}
                              />
                              <text
                                x={radarChartStats.padL - 8}
                                y={y + 3}
                                textAnchor="end"
                                fontSize={10}
                                fill="#64748B"
                                fontFamily="IBM Plex Mono, monospace"
                              >
                                {Math.round(val / 1000).toLocaleString()}k
                              </text>
                            </g>
                          );
                        })}
                        {radarChartStats.targetY >= radarChartStats.padT &&
                          radarChartStats.targetY <= radarChartStats.h - radarChartStats.padB && (
                            <line
                              x1={radarChartStats.padL}
                              y1={radarChartStats.targetY}
                              x2={radarChartStats.w - radarChartStats.padR}
                              y2={radarChartStats.targetY}
                              stroke="#15803D"
                              strokeWidth={1.5}
                              strokeDasharray="4 4"
                            />
                          )}
                        <path
                          d={radarChartStats.coords
                            .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x} ${c.y}`)
                            .join(' ')}
                          fill="none"
                          stroke="#1D4ED8"
                          strokeWidth={2}
                        />
                        {radarChartStats.coords.map((c, idx) => (
                          <circle
                            key={`${c.dateKst}-${idx}`}
                            cx={c.x}
                            cy={c.y}
                            r={radarHoverIdx === idx ? 5 : 3}
                            fill={radarHoverIdx === idx ? '#1D4ED8' : '#FFFFFF'}
                            stroke="#1D4ED8"
                            strokeWidth={2}
                            onMouseEnter={() => setRadarHoverIdx(idx)}
                            onMouseLeave={() => setRadarHoverIdx(null)}
                            className="cursor-pointer"
                          />
                        ))}
                        {radarChartStats.coords.map((c, idx) =>
                          idx === 0 || idx === radarChartStats.coords.length - 1 ? (
                            <text
                              key={`rx-${c.dateKst}-${idx}`}
                              x={c.x}
                              y={radarChartStats.h - 5}
                              textAnchor={idx === 0 ? 'start' : 'end'}
                              fontSize={10}
                              fill="#64748B"
                              fontFamily="IBM Plex Mono, monospace"
                            >
                              {c.dateKst.slice(5)}
                            </text>
                          ) : null
                        )}
                      </svg>
                      {radarHoverIdx !== null && radarChartStats.coords[radarHoverIdx] && (
                        <div className="mt-2 px-2.5 py-1 rounded bg-slate-900 text-white text-xs font-mono inline-flex items-center gap-3 tabular-nums">
                          <span>{radarChartStats.coords[radarHoverIdx].dateKst}</span>
                          <span className="font-bold">
                            {formatKrw(radarChartStats.coords[radarHoverIdx].priceKrw)}
                          </span>
                          <span className="text-slate-300 font-sans">
                            {radarChartStats.coords[radarHoverIdx].source}
                          </span>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="p-6 text-center text-xs text-slate-500 bg-white border border-dashed border-slate-200 rounded-lg">
                      아직 누적된 가격 이력이 없습니다. [지금 점검] 또는 전체 탐색 시 일자별 가격이 자동 기록됩니다.
                    </div>
                  )}
                </>
              ) : null}
            </div>
          </div>
        )}
      </section>

      {/* Hybrid Cross-Matrix Watchlist Builder */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              지정 관심 노선 교차 등록 ({watchlist.length} / {settings.watchlistMaxCount}개 등록됨)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              출발 공항(복수)과 도착 도시(복수)를 선택하면 실제 직항이 운항되는 유효 조합만 자동 추출해 개별 노선으로 추적합니다.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 text-xs text-slate-600 shrink-0">
            <span className="font-medium">최대 등록 개수</span>
            <input
              type="number"
              min={1}
              max={50}
              value={maxCountDraft}
              onChange={(e) => setMaxCountDraft(e.target.value)}
              onBlur={commitMaxCount}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitMaxCount();
                }
              }}
              aria-label="최대 등록 개수"
              className="w-16 px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-md"
            />
            <span className="text-slate-400">개</span>
            <button
              type="button"
              onClick={commitMaxCount}
              className="px-2.5 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800 whitespace-nowrap"
            >
              적용
            </button>
          </div>
        </div>

        <form onSubmit={handleCreate} className="space-y-5">

        {/* Step 1: Multiple Origins + Common Options */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-3 border-t border-slate-100">
          <div className="lg:col-span-5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">
                1. 출발 공항 선택 ({selectedOrigins.length}개 선택됨)
              </span>
              <button
                type="button"
                onClick={() => setSelectedOrigins(['ICN', 'GMP', 'CJJ', 'PUS'])}
                className="text-[11px] text-blue-700 hover:underline"
              >
                전체 선택
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {(['ICN', 'GMP', 'CJJ', 'PUS'] as DepartureAirportCode[]).map((code) => {
                const active = selectedOrigins.includes(code);
                const label =
                  code === 'ICN'
                    ? '인천 (ICN)'
                    : code === 'GMP'
                    ? '김포 (GMP)'
                    : code === 'CJJ'
                    ? '청주 (CJJ)'
                    : '김해 (PUS)';
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() =>
                      setSelectedOrigins((prev) =>
                        prev.includes(code)
                          ? prev.length > 1
                            ? prev.filter((x) => x !== code)
                            : prev
                          : [...prev, code]
                      )
                    }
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

          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <label className="block text-xs text-slate-600">
              <span className="block mb-1 font-medium">여정 구분</span>
              <select
                value={tripType}
                onChange={(e) => setTripType(e.target.value as TripType)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
              >
                <option value="roundtrip">왕복</option>
                <option value="oneway">편도</option>
              </select>
            </label>

            <label className="block text-xs text-slate-600">
              <span className="block mb-1 font-medium">기본 목표가 (미리보기 미수정 시)</span>
              <input
                type="number"
                step={10000}
                min={30000}
                value={defaultTargetPrice}
                onChange={(e) => setDefaultTargetPrice(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-lg"
              />
            </label>

            <label className="flex items-center gap-2 text-xs text-slate-700 py-2 cursor-pointer">
              <input
                type="checkbox"
                checked={includeBaggage}
                onChange={(e) => setIncludeBaggage(e.target.checked)}
                className="rounded border-slate-300 text-blue-700"
              />
              <span>위탁 수하물 포함 기준</span>
            </label>
          </div>
        </div>

        {/* Step 2: Multiple Destination Cities */}
        <div className="space-y-2.5 pt-3 border-t border-slate-100">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-700">
              2. 도착 도시(공항) 선택 ({selectedCities.length}개 선택됨)
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCountryFilter('ALL')}
                className={`px-2 py-1 text-[11px] rounded-md border ${
                  countryFilter === 'ALL'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                전체 국가
              </button>
              {countries
                .filter(
                  (c) =>
                    c.isActive && !(settings.excludedCountryCodes ?? []).includes(c.code)
                )
                .map((c) => (
                  <button
                    key={c.code}
                    type="button"
                    onClick={() => setCountryFilter(c.code)}
                    className={`px-2 py-1 text-[11px] rounded-md border ${
                      countryFilter === c.code
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {c.nameKo}
                  </button>
                ))}
              {selectedCities.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedCities([])}
                  className="ml-2 text-[11px] text-rose-700 hover:underline"
                >
                  선택 해제
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {visibleCitiesForPicker.map((city) => {
              const selected = selectedCities.includes(city.code);
              const countryName = countryMap.get(city.countryCode)?.nameKo ?? city.countryCode;
              return (
                <button
                  key={city.code}
                  type="button"
                  onClick={() =>
                    setSelectedCities((prev) =>
                      prev.includes(city.code)
                        ? prev.filter((x) => x !== city.code)
                        : [...prev, city.code]
                    )
                  }
                  className={`px-2.5 py-1.5 text-xs rounded-md border transition-colors ${
                    selected
                      ? 'bg-blue-50 text-blue-800 border-blue-400 font-semibold'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {countryName} · {city.nameKo} ({city.airportCode})
                </button>
              );
            })}
          </div>
        </div>

        {/* Step 3: Valid Direct Combinations Preview & Per-Route Target Override */}
        <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs">
              <span className="font-semibold text-slate-900">
                3. 교차 유효 직항 조합 미리보기
              </span>
              <span className="text-slate-500 ml-2 tabular-nums">
                유효 직항 {crossMatrix.valid.length}건 (신규 등록 가능 {crossMatrix.newValid.length}건)
                {crossMatrix.nonDirect.length > 0
                  ? ` · 미운항 자동 제외 ${crossMatrix.nonDirect.length}건`
                  : ''}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {watchlist.length + crossMatrix.newValid.length > settings.watchlistMaxCount &&
                watchlist.length + crossMatrix.newValid.length <= 50 && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => submitBatch(true)}
                    className="px-3 py-1.5 text-xs font-medium rounded-md border border-blue-300 bg-blue-50 text-blue-800 hover:bg-blue-100 whitespace-nowrap disabled:opacity-50"
                  >
                    한도를 {watchlist.length + crossMatrix.newValid.length}개로 늘리고 일괄 등록
                  </button>
                )}
              <button
                type="submit"
                disabled={submitting || crossMatrix.newValid.length === 0}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium bg-blue-700 text-white rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
                <span>
                  {submitting
                    ? '등록 중...'
                    : `유효 노선 ${crossMatrix.newValid.length}건 등록`}
                </span>
              </button>
            </div>
          </div>

          {crossMatrix.valid.length === 0 ? (
            <p className="text-xs text-slate-500">
              선택한 출발 공항과 도착 도시 사이에 등록할 직항 노선이 없습니다.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
              {crossMatrix.valid.map((row) => {
                const targetVal = customTargets[row.key] ?? row.suggestedTarget;
                return (
                  <div
                    key={row.key}
                    className={`px-3 py-2 rounded-md border text-xs flex items-center justify-between gap-2 ${
                      row.alreadyRegistered
                        ? 'bg-slate-100 border-slate-200 text-slate-500'
                        : 'bg-white border-slate-200 text-slate-900'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-semibold truncate">
                        {row.departureAirport} → {row.city.nameKo} ({row.city.airportCode})
                      </p>
                      <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                        {row.alreadyRegistered
                          ? '이미 추적 중'
                          : row.currentBestPrice
                          ? `현재 최저 ${formatKrw(row.currentBestPrice)}`
                          : '신규 추적'}
                      </p>
                    </div>
                    {!row.alreadyRegistered && (
                      <div className="flex items-center gap-1 shrink-0">
                        <span className="text-[11px] text-slate-400">목표</span>
                        <input
                          type="number"
                          step={5000}
                          min={30000}
                          value={targetVal}
                          onChange={(e) =>
                            setCustomTargets((prev) => ({
                              ...prev,
                              [row.key]: Math.max(30000, Number(e.target.value) || 30000),
                            }))
                          }
                          aria-label={`${row.departureAirport}에서 ${row.city.nameKo} 목표가`}
                          className="w-24 px-2 py-1 text-xs font-mono tabular-nums border border-slate-200 rounded bg-white text-right"
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {crossMatrix.nonDirect.length > 0 && (
            <p className="text-[11px] text-slate-500">
              직항 미운항으로 자동 제외됨:{' '}
              {crossMatrix.nonDirect
                .map((x) => `${x.departureAirport}→${x.city.nameKo}(${x.city.airportCode})`)
                .join(', ')}
            </p>
          )}
        </div>

        {errorMsg && (
          <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-md px-3 py-2">
            {errorMsg}
          </p>
        )}
        </form>
      </div>

      {/* Tracked Routes Table + Price History Chart */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">추적 중인 관심 노선</h2>
              <span className="text-[11px] text-slate-500">노선 선택 시 가격 그래프 표시</span>
            </div>
            {watchlist.length > 0 && (
              <button
                type="button"
                onClick={onClearWatchlist}
                className="px-2.5 py-1 text-xs font-medium text-rose-700 border border-rose-200 rounded-md hover:bg-rose-50 whitespace-nowrap"
              >
                전체 비우기
              </button>
            )}
          </div>

          {enrichedItems.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              등록된 관심 노선이 없습니다. 위 양식에서 첫 번째 노선을 추가하세요.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {enrichedItems.map((entry) => {
                const isSelected = activeEntry?.item.id === entry.item.id;
                const isEditing = editingPriceId === entry.item.id;
                return (
                  <div
                    key={entry.item.id}
                    onClick={() => setSelectedId(entry.item.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') setSelectedId(entry.item.id);
                    }}
                    className={`p-4 cursor-pointer transition-colors ${
                      isSelected ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-slate-900">
                            {entry.item.departureAirport} → {entry.city?.nameKo ?? entry.item.cityCode}
                          </span>
                          <span className="text-xs text-slate-500">
                            {entry.item.tripType === 'roundtrip' ? '왕복' : '편도'}
                            {entry.item.includeBaggage ? ' · 수하물' : ''}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5 font-mono">
                          최근 확인: {entry.item.lastCheckedKst}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {entry.best && (
                          <DealGradeTag
                            grade={entry.best.dealGrade}
                            discountRate={entry.best.discountRate}
                          />
                        )}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteWatchlist(entry.item.id);
                          }}
                          className="p-1.5 text-slate-400 hover:text-rose-600 rounded"
                          aria-label="관심 노선 삭제"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div>
                        <span className="text-slate-500">현재 최저가: </span>
                        <span className="font-mono font-bold text-slate-900 tabular-nums">
                          {entry.effectivePrice !== null
                            ? formatKrw(entry.effectivePrice)
                            : '데이터 수집 필요'}
                        </span>
                      </div>

                      <div
                        className="flex items-center gap-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <span className="text-slate-500">목표가:</span>
                        {isEditing ? (
                          <form
                            onSubmit={async (e) => {
                              e.preventDefault();
                              await onUpdateTargetPrice(
                                entry.item.id,
                                Math.max(50000, Number(editingPriceVal) || entry.item.targetPriceKrw)
                              );
                              setEditingPriceId(null);
                            }}
                            className="inline-flex items-center gap-1"
                          >
                            <input
                              type="number"
                              value={editingPriceVal}
                              onChange={(e) => setEditingPriceVal(e.target.value)}
                              className="w-24 px-1.5 py-0.5 text-xs font-mono border border-blue-500 rounded bg-white"
                            />
                            <button
                              type="submit"
                              className="px-2 py-0.5 bg-blue-700 text-white rounded text-[11px]"
                            >
                              저장
                            </button>
                          </form>
                        ) : (
                          <button
                            onClick={() => {
                              setEditingPriceId(entry.item.id);
                              setEditingPriceVal(String(entry.item.targetPriceKrw));
                            }}
                            className="font-mono font-semibold text-blue-700 hover:underline tabular-nums"
                          >
                            {formatKrw(entry.item.targetPriceKrw)}
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500 font-mono tabular-nums">
                      <span>
                        7일 변동:{' '}
                        {entry.diff7d !== null
                          ? `${entry.diff7d > 0 ? '+' : ''}${formatKrw(entry.diff7d)}`
                          : '-'}
                        {' · '}30일 변동:{' '}
                        {entry.diff30d !== null
                          ? `${entry.diff30d > 0 ? '+' : ''}${formatKrw(entry.diff30d)}`
                          : '-'}
                      </span>
                      {entry.targetReached ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-sans font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          목표 달성
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-slate-500 font-sans">
                          <Clock className="w-3 h-3" />
                          추적 대기
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Price Trend Graph */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          {activeEntry ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    {activeEntry.item.departureAirport} →{' '}
                    {activeEntry.city?.nameKo ?? activeEntry.item.cityCode} 가격 변동 이력
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    동일 조건({activeEntry.item.tripType === 'roundtrip' ? '왕복' : '편도'} ·{' '}
                    {activeEntry.item.includeBaggage ? '수하물 포함' : '기본 운임'}) 기준 시계열
                  </p>
                </div>

                <div className="inline-flex p-1 bg-slate-100 rounded-lg">
                  {([7, 30, 60] as const).map((d) => (
                    <button
                      key={d}
                      onClick={() => setHistoryDays(d)}
                      className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                        historyDays === d ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                      }`}
                    >
                      최근 {d}일
                    </button>
                  ))}
                </div>
              </div>

              {chartStats ? (
                <div className="relative">
                  <svg viewBox={`0 0 ${CW} ${CH}`} className="w-full h-auto">
                    {/* Horizontal gridlines */}
                    {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                      const val = Math.round(chartStats.min + (chartStats.max - chartStats.min) * (1 - t));
                      const y = PAD_T + t * (CH - PAD_T - PAD_B);
                      return (
                        <g key={t}>
                          <line
                            x1={PAD_L}
                            y1={y}
                            x2={CW - PAD_R}
                            y2={y}
                            stroke="#E2E8F0"
                            strokeWidth={1}
                          />
                          <text
                            x={PAD_L - 8}
                            y={y + 3}
                            textAnchor="end"
                            fontSize={10}
                            fill="#64748B"
                            fontFamily="IBM Plex Mono, monospace"
                          >
                            {Math.round(val / 1000).toLocaleString()}k
                          </text>
                        </g>
                      );
                    })}

                    {/* Target Price line */}
                    {chartStats.targetY !== null &&
                      chartStats.targetY >= PAD_T &&
                      chartStats.targetY <= CH - PAD_B && (
                        <g>
                          <line
                            x1={PAD_L}
                            y1={chartStats.targetY}
                            x2={CW - PAD_R}
                            y2={chartStats.targetY}
                            stroke="#15803D"
                            strokeWidth={1.5}
                            strokeDasharray="4 4"
                          />
                          <text
                            x={CW - PAD_R}
                            y={chartStats.targetY - 5}
                            textAnchor="end"
                            fontSize={10}
                            fontWeight={600}
                            fill="#15803D"
                          >
                            목표가 {formatKrw(activeEntry.item.targetPriceKrw)}
                          </text>
                        </g>
                      )}

                    {/* Price line path */}
                    <path
                      d={chartStats.coords
                        .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x} ${c.y}`)
                        .join(' ')}
                      fill="none"
                      stroke="#1D4ED8"
                      strokeWidth={2}
                    />

                    {/* Data points */}
                    {chartStats.coords.map((c, idx) => (
                      <circle
                        key={c.dateKst}
                        cx={c.x}
                        cy={c.y}
                        r={hoverIdx === idx ? 5 : 2.5}
                        fill={hoverIdx === idx ? '#1D4ED8' : '#FFFFFF'}
                        stroke="#1D4ED8"
                        strokeWidth={1.8}
                        onMouseEnter={() => setHoverIdx(idx)}
                        onMouseLeave={() => setHoverIdx(null)}
                        className="cursor-pointer"
                      />
                    ))}

                    {/* X axis labels */}
                    {chartStats.coords.length > 0 && (
                      <>
                        <text
                          x={chartStats.coords[0].x}
                          y={CH - 6}
                          textAnchor="start"
                          fontSize={10}
                          fill="#64748B"
                          fontFamily="IBM Plex Mono, monospace"
                        >
                          {chartStats.coords[0].dateKst.slice(5)}
                        </text>
                        <text
                          x={chartStats.coords[chartStats.coords.length - 1].x}
                          y={CH - 6}
                          textAnchor="end"
                          fontSize={10}
                          fill="#64748B"
                          fontFamily="IBM Plex Mono, monospace"
                        >
                          {chartStats.coords[chartStats.coords.length - 1].dateKst.slice(5)}
                        </text>
                      </>
                    )}
                  </svg>

                  {hoverIdx !== null && chartStats.coords[hoverIdx] && (
                    <div className="mt-2 px-3 py-1.5 rounded bg-slate-900 text-white text-xs font-mono inline-flex items-center gap-3 tabular-nums">
                      <span>{chartStats.coords[hoverIdx].dateKst}</span>
                      <span className="font-bold">{formatKrw(chartStats.coords[hoverIdx].priceKrw)}</span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
                  해당 조건의 가격 이력이 아직 수집되지 않았습니다.
                </div>
              )}

              {activeEntry.best && (
                <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-slate-600">
                    현재 최저가 항공편: <strong className="text-slate-900">{activeEntry.best.airlineNameKo}</strong> ·{' '}
                    <span className="font-mono tabular-nums">
                      {(() => {
                        const s = getFlightScheduleDisplay(activeEntry.best);
                        return `가는 ${s.outboundSummary}${
                          s.isRoundtrip && s.returnSummary ? ` · 귀국 ${s.returnSummary}` : ''
                        }`;
                      })()}
                    </span>{' '}
                    ·{' '}
                    <span className="font-mono font-bold text-blue-700">
                      {formatKrw(activeEntry.best.listedPrice)}
                    </span>
                  </div>
                  <button
                    onClick={() => activeEntry.best && onSelectFlight(activeEntry.best)}
                    className="px-3.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-800"
                  >
                    상세 운임·카드 할인 확인
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="p-12 text-center text-xs text-slate-500">
              왼쪽 목록에서 관심 노선을 선택하면 가격 변동 그래프를 확인할 수 있습니다.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
