import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { City, DepartureAirportCode, EnrichedFlightOffer, TripType } from '../types/flight';
import {
  addDaysKst,
  diffDaysKst,
  formatKrw,
  getFlightScheduleDisplay,
  getKoreanHolidayName,
  getTripDurationDays,
} from '../utils/flightCalc';
import { DealGradeTag } from './GradeBadge';

interface CalendarViewProps {
  offers: EnrichedFlightOffer[];
  cities: City[];
  todayKst: string;
  minDaysUntilDeparture?: number;
  onSelectFlight: (flight: EnrichedFlightOffer) => void;
}

const WEEKDAYS_KO = ['일', '월', '화', '수', '목', '금', '토'];

export function CalendarView({
  offers,
  cities,
  todayKst,
  minDaysUntilDeparture = 10,
  onSelectFlight,
}: CalendarViewProps) {
  const [selectedCityCode, setSelectedCityCode] = useState<string>('OSA');
  const [airportFilter, setAirportFilter] = useState<'ALL' | DepartureAirportCode>('ALL');
  const [tripType, setTripType] = useState<TripType>('roundtrip');
  const [weeksCount, setWeeksCount] = useState<4 | 6 | 8>(6);
  const [includeBaggageInPrice, setIncludeBaggageInPrice] = useState<boolean>(false);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [weekOffset, setWeekOffset] = useState<number>(0);

  const minDays = Math.max(10, minDaysUntilDeparture);
  const minAllowedDate = useMemo(() => addDaysKst(todayKst, minDays), [todayKst, minDays]);

  // Build calendar start Sunday from (today + minDays + weekOffset*7)
  const startSunday = useMemo(() => {
    const anchor = addDaysKst(minAllowedDate, weekOffset * 7);
    const [y, m, d] = anchor.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    const dow = dt.getUTCDay();
    return addDaysKst(anchor, -dow);
  }, [minAllowedDate, weekOffset]);

  const calendarDays = useMemo(() => {
    const totalDays = weeksCount * 7;
    return Array.from({ length: totalDays }, (_, idx) => addDaysKst(startSunday, idx));
  }, [startSunday, weeksCount]);

  // Offers matching city, airport, tripType, >= minDays
  const matchingOffers = useMemo(() => {
    return offers.filter(
      (o) =>
        o.isDirect &&
        o.arrivalCityCode === selectedCityCode &&
        o.tripType === tripType &&
        o.daysUntilDeparture >= minDays &&
        (airportFilter === 'ALL' || o.departureAirport === airportFilter)
    );
  }, [offers, selectedCityCode, tripType, airportFilter, minDays]);

  const getComparablePrice = (o: EnrichedFlightOffer) =>
    includeBaggageInPrice && !o.checkedBaggageIncluded
      ? o.listedPrice + o.checkedBaggageFee
      : o.listedPrice;

  // Map date -> sorted offers
  const offersByDate = useMemo(() => {
    const map = new Map<string, EnrichedFlightOffer[]>();
    for (const o of matchingOffers) {
      const list = map.get(o.departureDate) ?? [];
      list.push(o);
      map.set(o.departureDate, list);
    }
    for (const [k, list] of map.entries()) {
      list.sort((a, b) => getComparablePrice(a) - getComparablePrice(b));
      map.set(k, list);
    }
    return map;
  }, [matchingOffers, includeBaggageInPrice]);

  // Compute min and avg daily cheapest price for color tiers
  const { minDailyPrice, avgDailyPrice } = useMemo(() => {
    const dailyMins: number[] = [];
    for (const list of offersByDate.values()) {
      if (list.length > 0) {
        dailyMins.push(getComparablePrice(list[0]));
      }
    }
    if (dailyMins.length === 0) return { minDailyPrice: 0, avgDailyPrice: 0 };
    const min = Math.min(...dailyMins);
    const avg = dailyMins.reduce((s, v) => s + v, 0) / dailyMins.length;
    return { minDailyPrice: min, avgDailyPrice: avg };
  }, [offersByDate, includeBaggageInPrice]);

  // Active selected date defaults to cheapest available date if null or empty
  const effectiveSelectedDate = useMemo(() => {
    if (selectedDate && offersByDate.has(selectedDate)) return selectedDate;
    let bestDate: string | null = null;
    let bestPrice = Infinity;
    for (const [date, list] of offersByDate.entries()) {
      const p = getComparablePrice(list[0]);
      if (p < bestPrice) {
        bestPrice = p;
        bestDate = date;
      }
    }
    return bestDate;
  }, [selectedDate, offersByDate, includeBaggageInPrice]);

  const selectedDayOffers = effectiveSelectedDate
    ? offersByDate.get(effectiveSelectedDate) ?? []
    : [];

  // Airport & Airline summary for selected city
  const airportComparison = useMemo(() => {
    const codes: DepartureAirportCode[] = ['ICN', 'GMP', 'CJJ', 'PUS'];
    return codes.map((code) => {
      const list = offers
        .filter(
          (o) =>
            o.isDirect &&
            o.arrivalCityCode === selectedCityCode &&
            o.tripType === tripType &&
            o.departureAirport === code &&
            o.daysUntilDeparture >= minDays
        )
        .sort((a, b) => getComparablePrice(a) - getComparablePrice(b));
      return { code, best: list[0] ?? null };
    });
  }, [offers, selectedCityCode, tripType, includeBaggageInPrice, minDays]);

  const selectedCity = cities.find((c) => c.code === selectedCityCode);

  return (
    <div className="space-y-5">
      {/* Controls */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <label className="text-xs font-medium text-slate-600 flex items-center gap-2">
              <span>목적지 도시</span>
              <select
                value={selectedCityCode}
                onChange={(e) => {
                  setSelectedCityCode(e.target.value);
                  setSelectedDate(null);
                }}
                className="px-3 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg text-slate-900"
              >
                {cities.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.nameKo} ({c.airportCode})
                  </option>
                ))}
              </select>
            </label>

            <div className="inline-flex p-1 bg-slate-100 rounded-lg">
              {(['ALL', 'ICN', 'GMP', 'CJJ', 'PUS'] as const).map((ap) => (
                <button
                  key={ap}
                  onClick={() => setAirportFilter(ap)}
                  className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                    airportFilter === ap
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {ap === 'ALL' ? '공항 전체' : ap}
                </button>
              ))}
            </div>

            <div className="inline-flex p-1 bg-slate-100 rounded-lg">
              <button
                onClick={() => setTripType('roundtrip')}
                className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                  tripType === 'roundtrip' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                왕복
              </button>
              <button
                onClick={() => setTripType('oneway')}
                className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                  tripType === 'oneway' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                편도
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={includeBaggageInPrice}
                onChange={(e) => setIncludeBaggageInPrice(e.target.checked)}
                className="rounded border-slate-300 text-blue-700"
              />
              <span>위탁 수하물 비용 합산</span>
            </label>

            <div className="inline-flex p-1 bg-slate-100 rounded-lg">
              {([4, 6, 8] as const).map((w) => (
                <button
                  key={w}
                  onClick={() => setWeeksCount(w)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                    weeksCount === w ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {w}주
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Airport Comparison Mini-Strip for Selected City */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-3 border-t border-slate-100">
          {airportComparison.map(({ code, best }) => (
            <div
              key={code}
              className="px-3.5 py-2.5 rounded-lg border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2"
            >
              <div>
                <span className="text-xs font-medium text-slate-600">
                  {code} → {selectedCity?.nameKo}
                </span>
                <p className="text-xs text-slate-400 font-mono tabular-nums">
                  {best
                    ? (() => {
                        const s = getFlightScheduleDisplay(best);
                        return `${best.airlineNameKo} · 가는 ${s.outboundSummary}${
                          s.isRoundtrip && s.returnSummary ? ` · 귀국 ${s.returnSummary}` : ''
                        }`;
                      })()
                    : '운항/검색 결과 없음'}
                </p>
              </div>
              <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                {best ? formatKrw(getComparablePrice(best)) : '-'}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Legend + Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-emerald-700 inline-block" />
            <span>가장 저렴한 날짜 (최저가)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-emerald-100 border border-emerald-300 inline-block" />
            <span>평균보다 저렴</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-white border border-slate-300 inline-block" />
            <span>평균 수준</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-amber-100 border border-amber-300 inline-block" />
            <span>평균보다 비쌈 (주의)</span>
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setWeekOffset((w) => Math.max(0, w - 2))}
            disabled={weekOffset === 0}
            className="p-1.5 rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            aria-label="이전 기간"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-xs font-mono text-slate-600 tabular-nums">
            {calendarDays[0]} ~ {calendarDays[calendarDays.length - 1]}
          </span>
          <button
            onClick={() => setWeekOffset((w) => Math.min(6, w + 2))}
            disabled={weekOffset >= 6}
            className="p-1.5 rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            aria-label="다음 기간"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Calendar + Selected Date Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 items-start">
        <div className="xl:col-span-2 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50">
            {WEEKDAYS_KO.map((day, idx) => (
              <div
                key={day}
                className={`py-2.5 text-center text-xs font-semibold ${
                  idx === 0 ? 'text-rose-600' : idx === 6 ? 'text-blue-700' : 'text-slate-600'
                }`}
              >
                {day}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 divide-x divide-y divide-slate-100">
            {calendarDays.map((dateStr) => {
              const daysOut = diffDaysKst(todayKst, dateStr);
              const isBeforeMin = daysOut < minDays;
              const dayOffers = offersByDate.get(dateStr) ?? [];
              const bestOffer = dayOffers[0];
              const price = bestOffer ? getComparablePrice(bestOffer) : null;
              const isSelected = effectiveSelectedDate === dateStr;

              let tierClass = 'bg-white text-slate-900';
              let tierLabel = '';
              if (isBeforeMin) {
                tierClass = 'bg-slate-100/80 text-slate-400';
              } else if (price !== null) {
                if (price === minDailyPrice) {
                  tierClass = 'bg-emerald-700 text-white';
                  tierLabel = '최저가';
                } else if (price <= avgDailyPrice * 0.94) {
                  tierClass = 'bg-emerald-50 text-emerald-900';
                  tierLabel = '저렴';
                } else if (price >= avgDailyPrice * 1.07) {
                  tierClass = 'bg-amber-50 text-amber-900';
                  tierLabel = '주의';
                } else {
                  tierLabel = '평균';
                }
              }

              const mmdd = dateStr.slice(5);
              const holidayName = getKoreanHolidayName(dateStr);

              return (
                <button
                  key={dateStr}
                  disabled={isBeforeMin || !bestOffer}
                  onClick={() => setSelectedDate(dateStr)}
                  className={`min-h-[86px] p-2 text-left flex flex-col justify-between transition-colors relative ${tierClass} ${
                    isSelected ? 'ring-2 ring-inset ring-blue-600' : ''
                  } ${bestOffer && !isBeforeMin ? 'hover:opacity-90 cursor-pointer' : 'cursor-default'}`}
                >
                  <div className="flex items-center justify-between w-full gap-1">
                    <span className="font-mono text-[11px] tabular-nums opacity-80 truncate">
                      {mmdd}
                      {holidayName && (
                        <span
                          className={`ml-1 font-sans text-[10px] font-semibold ${
                            price === minDailyPrice && !isBeforeMin ? 'text-amber-200' : 'text-rose-700'
                          }`}
                        >
                          {holidayName}
                        </span>
                      )}
                    </span>
                    {tierLabel && (
                      <span className="text-[10px] font-semibold shrink-0">
                        {tierLabel}
                      </span>
                    )}
                  </div>

                  {isBeforeMin ? (
                    <span className="text-[10px] text-slate-400">{minDays}일 미만 제외</span>
                  ) : bestOffer && price !== null ? (
                    <div>
                      <div className="font-mono text-xs font-bold tabular-nums leading-tight">
                        {Math.round(price / 1000).toLocaleString()}천원
                      </div>
                      <div className="text-[10px] opacity-80 truncate mt-0.5">
                        {bestOffer.departureAirport} · {bestOffer.airlineCode}
                        {(() => {
                          const days = getTripDurationDays(bestOffer);
                          return days !== null ? ` (${days}일)` : '';
                        })()}
                      </div>
                    </div>
                  ) : (
                    <span className="text-[10px] text-slate-400">검색 결과 없음</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Date Flight List */}
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                <CalendarIcon className="w-4 h-4 text-blue-700" />
                <span>{effectiveSelectedDate ?? '날짜 선택'}</span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {selectedCity?.nameKo} 직항 출발 가능 항공편 {selectedDayOffers.length}건
              </p>
            </div>
          </div>

          {selectedDayOffers.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              표시할 검색 결과가 없습니다. 달력에서 가격이 표시된 날짜를 클릭하세요.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {selectedDayOffers.map((offer) => (
                <button
                  key={offer.id}
                  onClick={() => onSelectFlight(offer)}
                  className="w-full p-4 text-left hover:bg-slate-50 transition-colors space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900">
                      {offer.departureAirport} → {offer.arrivalAirportCode} · {offer.airlineNameKo}
                    </span>
                    <DealGradeTag grade={offer.dealGrade} discountRate={offer.discountRate} />
                  </div>
                  {(() => {
                    const s = getFlightScheduleDisplay(offer);
                    return (
                      <div className="text-xs text-slate-600 font-mono tabular-nums space-y-0.5">
                        <div>가는 {s.outboundSummary}</div>
                        <div>
                          {s.isRoundtrip && s.returnSummary ? `귀국 ${s.returnSummary}` : '편도 직항'}
                        </div>
                      </div>
                    );
                  })()}
                  <div className="text-[11px] flex flex-wrap items-center gap-1.5">
                    <span
                      className={`font-medium ${
                        offer.scheduleTier === 'prime' || offer.scheduleTier === 'after_work'
                          ? 'text-emerald-700'
                          : 'text-slate-600'
                      }`}
                    >
                      {offer.scheduleLabel}
                    </span>
                    <span className="text-slate-300">·</span>
                    <span
                      className={`font-medium ${
                        offer.requiredAnnualLeaveDays === 0 ? 'text-emerald-700' : 'text-blue-700'
                      }`}
                    >
                      연차 {offer.requiredAnnualLeaveDays}일
                    </span>
                    {offer.holidayNamesInTrip.length > 0 && (
                      <span className="text-rose-700 font-medium">
                        ({offer.holidayNamesInTrip.join(', ')})
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-xs text-slate-500">{offer.checkedBaggageSpec}</span>
                    <div className="text-right">
                      <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                        {formatKrw(getComparablePrice(offer))}
                      </span>
                      <span className="block font-mono text-[11px] text-blue-700 tabular-nums">
                        실결제 {formatKrw(offer.realPay.estimatedFinalPrice)}
                      </span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
