import {
  AlertCircle,
  Ban,
  BookmarkPlus,
  Check,
  CheckCircle2,
  ExternalLink,
  Pin,
  RefreshCw,
  Scale,
  ShieldCheck,
  TrendingDown,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  Airline,
  CreditCard,
  CustomRadarRule,
  EnrichedFlightOffer,
  Promotion,
  VerifyFlightResponse,
} from '../types/flight';
import {
  assessPriceTiming,
  buildFlightComparisonUrls,
  buildFscLccComparison,
  calculateRealPayBreakdown,
  computeDealGrade,
  diffDaysKst,
  formatDurationKo,
  formatKrw,
  getBookingSourceMeta,
  getFlightScheduleDisplay,
  getTodayKstDateString,
  getTripDurationDays,
} from '../utils/flightCalc';
import { DealGradeTag, ReliabilityLabel } from './GradeBadge';

interface FlightDetailModalProps {
  flight: EnrichedFlightOffer | null;
  allOffers?: EnrichedFlightOffer[];
  airlines: Airline[];
  creditCards: CreditCard[];
  promotions: Promotion[];
  customRadars?: CustomRadarRule[];
  requireBaggage: boolean;
  serpapiConfigured: boolean;
  isWatched: boolean;
  onClose: () => void;
  onAddWatchlist: (flight: EnrichedFlightOffer) => Promise<void>;
  onPinFixedRadar?: (flight: EnrichedFlightOffer) => Promise<void>;
  onVerifyFlight: (flight: EnrichedFlightOffer) => Promise<VerifyFlightResponse>;
  onMarkSoldOut: (offerId: string) => Promise<void>;
  onSelectFlight?: (flight: EnrichedFlightOffer) => void;
}

export function FlightDetailModal({
  flight,
  allOffers = [],
  airlines,
  creditCards,
  promotions,
  customRadars = [],
  requireBaggage,
  serpapiConfigured,
  isWatched,
  onClose,
  onAddWatchlist,
  onPinFixedRadar,
  onVerifyFlight,
  onMarkSoldOut,
  onSelectFlight,
}: FlightDetailModalProps) {
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [includeBaggageLocal, setIncludeBaggageLocal] = useState<boolean>(requireBaggage);
  const [adding, setAdding] = useState(false);
  const [pinning, setPinning] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [markingSoldOut, setMarkingSoldOut] = useState(false);
  const [verifyResult, setVerifyResult] = useState<VerifyFlightResponse | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  useEffect(() => {
    setVerifyResult(null);
    setVerifyError(null);
    setVerifying(false);
    setMarkingSoldOut(false);
    setPinning(false);
    setIncludeBaggageLocal(requireBaggage);
  }, [flight?.id, requireBaggage]);

  if (!flight) return null;

  const airline = airlines.find((a) => a.code === flight.airlineCode);
  const sourceMeta = getBookingSourceMeta(flight.bookingUrl, flight.dataSource, flight.isTestData);
  const comparisonUrls = buildFlightComparisonUrls(flight);
  const todayKst = getTodayKstDateString();
  const cacheDaysOld =
    sourceMeta.cacheDateText ? Math.max(0, diffDaysKst(sourceMeta.cacheDateText, todayKst)) : null;
  const breakdown = calculateRealPayBreakdown(
    flight,
    includeBaggageLocal,
    creditCards,
    promotions,
    selectedCardId
  );
  const localRealPayGrade = computeDealGrade(
    breakdown.estimatedFinalPrice,
    flight.effectiveBaselinePrice,
    flight.baselineTier === 'insufficient' ? 0 : 7,
    flight.baselineTier === 'insufficient' ? 3 : 7
  );

  const timing = assessPriceTiming(flight.priceHistory ?? [], flight.listedPrice);
  const fscLccComp = buildFscLccComparison(flight, allOffers);
  const isFixedPinned = customRadars.some(
    (r) =>
      r.mode === 'fixed_date' &&
      r.cityCodes.includes(flight.arrivalCityCode) &&
      r.fixedDepartureDate === flight.departureDate &&
      r.origins.includes(flight.departureAirport)
  );

  const handleWatch = async () => {
    setAdding(true);
    try {
      await onAddWatchlist(flight);
    } finally {
      setAdding(false);
    }
  };

  const handlePinFixed = async () => {
    if (!onPinFixedRadar || isFixedPinned) return;
    setPinning(true);
    try {
      await onPinFixedRadar(flight);
    } finally {
      setPinning(false);
    }
  };

  const handleVerify = async () => {
    setVerifying(true);
    setVerifyError(null);
    try {
      const res = await onVerifyFlight(flight);
      setVerifyResult(res);
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : '실시간 검증 중 오류가 발생했습니다.');
    } finally {
      setVerifying(false);
    }
  };

  const handleSoldOut = async () => {
    setMarkingSoldOut(true);
    setVerifyError(null);
    try {
      await onMarkSoldOut(flight.id);
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : '매진 제외 처리에 실패했습니다.');
    } finally {
      setMarkingSoldOut(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-end bg-slate-900/40"
      role="dialog"
      aria-modal="true"
      aria-label="항공권 상세 정보"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-2xl h-full bg-white border-l border-slate-200 overflow-y-auto flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span>{flight.isTestData ? '테스트 데이터' : '실시간 API 데이터'}</span>
              <span aria-hidden="true">·</span>
              <span>{flight.dataSource}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{flight.collectedAtKst}</span>
            </div>
            <h2 className="mt-1 text-lg font-semibold text-slate-900 truncate">
              {flight.departureAirport} → {flight.cityNameKo} ({flight.arrivalAirportCode}) ·{' '}
              {flight.tripType === 'roundtrip' ? '왕복 직항' : '편도 직항'}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors shrink-0"
            aria-label="닫기"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-6 flex-1">
          {/* Route & Schedule Summary */}
          <div className="border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-slate-900">
                  {flight.airlineNameKo} ({flight.flightNumber}
                  {flight.returnFlightNumber ? ` / 귀국 ${flight.returnFlightNumber}` : ''})
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  직항 확인됨 · 가는편 {formatDurationKo(flight.durationMinutes)}
                  {flight.tripType === 'roundtrip' && flight.returnDurationMinutes
                    ? ` · 오는편 ${formatDurationKo(flight.returnDurationMinutes)}`
                    : ''}{' '}
                  · 성인 {flight.passengers}인 기준 ·{' '}
                  <span className="text-slate-700 font-medium">
                    {flight.seasonLabel} / {flight.stayGroupLabel}
                  </span>
                </p>
                <p className="text-xs text-slate-600 mt-1">
                  <span
                    className={`font-semibold ${
                      flight.scheduleTier === 'prime' || flight.scheduleTier === 'after_work'
                        ? 'text-emerald-700'
                        : 'text-slate-700'
                    }`}
                  >
                    {flight.scheduleLabel}
                  </span>
                  {' · '}
                  <span
                    className={`font-semibold ${
                      flight.requiredAnnualLeaveDays === 0 ? 'text-emerald-700' : 'text-blue-700'
                    }`}
                  >
                    필요 연차 {flight.requiredAnnualLeaveDays}일
                  </span>
                  {flight.holidayNamesInTrip.length > 0 && (
                    <span className="text-rose-700 font-medium">
                      {' '}
                      ({flight.holidayNamesInTrip.join(', ')} 포함)
                    </span>
                  )}
                </p>
              </div>
              <div className="flex flex-col items-end gap-1">
                <div className="flex items-center gap-2">
                  <DealGradeTag
                    grade={flight.dealGrade}
                    discountRate={flight.discountRate}
                    fallbackLabel="노선/기간 표본 부족"
                    title={`기준 평균가(${formatKrw(flight.effectiveBaselinePrice)}) 산출 근거: ${flight.baselineSourceLabel}`}
                  />
                  <ReliabilityLabel reliability={flight.reliability} />
                </div>
                <span className="text-[11px] text-slate-500">
                  등급 기준: {flight.baselineSourceLabel}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-slate-100 text-sm">
              <div>
                <span className="text-xs text-slate-500 block">
                  가는 편 (출국 · {flight.departureAirport} → {flight.arrivalAirportCode})
                </span>
                <span className="font-mono font-medium text-slate-900 tabular-nums">
                  {flight.departureDate} {flight.departureTime} 출발
                </span>
                <span className="block font-mono text-xs text-slate-700 mt-0.5 tabular-nums">
                  →{' '}
                  {flight.arrivalDate && flight.arrivalDate !== flight.departureDate
                    ? `${flight.arrivalDate} `
                    : ''}
                  {flight.arrivalTime} 현지 도착 ({formatDurationKo(flight.durationMinutes)})
                </span>
                <span className="block text-[11px] text-slate-500 mt-0.5">
                  출발까지 {flight.daysUntilDeparture}일 남음
                </span>
              </div>
              <div>
                {(() => {
                  const days = getTripDurationDays(flight);
                  const retDepDate = flight.returnDepartureDate ?? flight.returnArrivalDate ?? flight.returnDate;
                  const retArrDate = flight.returnArrivalDate ?? flight.returnDate ?? flight.returnDepartureDate;
                  return (
                    <>
                      <span className="text-xs text-slate-500 block">
                        오는 편 (귀국 · {flight.arrivalAirportCode} → {flight.departureAirport}
                        {days !== null ? ` · ${days}일 일정` : ''})
                      </span>
                      {flight.tripType === 'oneway' || !retArrDate ? (
                        <span className="font-mono font-medium text-slate-600">
                          편도 직항 (귀국편 없음)
                        </span>
                      ) : flight.returnDepartureTime ? (
                        <>
                          <span className="font-mono font-medium text-slate-900 tabular-nums">
                            {retDepDate} {flight.returnDepartureTime} 현지 출발
                          </span>
                          <span className="block font-mono text-xs text-slate-700 mt-0.5 tabular-nums">
                            →{' '}
                            {retArrDate !== retDepDate ? `${retArrDate} ` : ''}
                            {flight.returnArrivalTime ?? '-'} 한국 도착
                            {flight.returnDurationMinutes
                              ? ` (${formatDurationKo(flight.returnDurationMinutes)})`
                              : ''}
                          </span>
                          <span className="block text-[11px] text-slate-500 mt-0.5">
                            {flight.returnFlightNumber
                              ? `귀국편 ${flight.returnFlightNumber}`
                              : `예약 상태: ${flight.availabilityStatus}`}
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="font-mono font-medium text-slate-900 tabular-nums">
                            {retArrDate} 한국 도착
                          </span>
                          <span className="block text-xs text-amber-700 mt-0.5">
                            귀국 비행 시간 미확인 · 위 실시간 검증으로 정확한 시간 조회 가능
                          </span>
                        </>
                      )}
                    </>
                  );
                })()}
              </div>
              <div>
                <span className="text-xs text-slate-500 block">위탁 수하물 조건</span>
                <span className="font-medium text-slate-900">{flight.checkedBaggageSpec}</span>
                {!flight.checkedBaggageIncluded && (
                  <span className="block text-xs text-slate-500 mt-0.5 tabular-nums">
                    추가 시 +{formatKrw(flight.checkedBaggageFee)}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Live Seat Verification & Booking Provenance */}
          <div
            className={`border rounded-lg p-5 space-y-3 ${
              flight.availabilityStatus === '예약 가능 확인'
                ? 'border-emerald-200 bg-emerald-50/40'
                : flight.availabilityStatus === '가격 확인 불가'
                  ? 'border-rose-200 bg-rose-50/40'
                  : 'border-amber-200 bg-amber-50/40'
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  {flight.availabilityStatus === '예약 가능 확인' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
                  )}
                  <span>
                    가격 근거 및 좌석 상태: {flight.availabilityStatus}
                  </span>
                </div>
                <p className="text-xs text-slate-700">
                  가격 출처: <strong>{sourceMeta.providerLabel}</strong>
                  {sourceMeta.cacheDateText && (
                    <span
                      className={`ml-1.5 font-mono ${
                        cacheDaysOld !== null && cacheDaysOld >= 2
                          ? 'text-amber-800 font-semibold'
                          : 'text-slate-600'
                      }`}
                    >
                      (캐시 기준일: {sourceMeta.cacheDateText}
                      {cacheDaysOld !== null && cacheDaysOld > 0 ? ` · ${cacheDaysOld}일 전` : ''})
                    </span>
                  )}
                </p>
                {sourceMeta.isCachedUnverified && (
                  <p className="text-xs text-amber-900">
                    {cacheDaysOld !== null && cacheDaysOld >= 2
                      ? `※ 캐시 기준일이 ${cacheDaysOld}일 경과하여 현재 실제 가격·좌석과 차이가 날 수 있습니다. 오른쪽 "Google Flights 실시간 좌석·가격 검증" 버튼으로 오늘 기준 최신 운임을 바로 재조회하세요.`
                      : '※ 캐시 검색 결과는 수집 시점 이후 초특가 좌석 매진이나 요금 인상이 발생할 수 있습니다. 예약 전 실시간 좌석 검증을 실행하거나 검색 출처 사이트에서 직접 확인하세요.'}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleVerify}
                  disabled={verifying || !serpapiConfigured}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${verifying ? 'animate-spin' : ''}`} />
                  <span>{verifying ? '실시간 확인 중...' : 'Google Flights 실시간 좌석·가격 검증'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleSoldOut}
                  disabled={markingSoldOut}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-rose-200 bg-white text-rose-700 hover:bg-rose-50 disabled:opacity-50 whitespace-nowrap"
                >
                  <Ban className="w-3.5 h-3.5" />
                  <span>{markingSoldOut ? '처리 중...' : '매진/품절 제외'}</span>
                </button>
              </div>
            </div>

            {/* 1-Click External Price Comparison (Naver Flights & Skyscanner) */}
            <div className="pt-3 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-2.5">
              <div className="text-xs text-slate-600">
                <span className="font-semibold text-slate-800">동일 일정 원클릭 최저가 비교</span>
                <span className="ml-2 font-mono text-[11px] text-slate-500">
                  ({comparisonUrls.routeSummary} · 성인 1인)
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={comparisonUrls.naverFlightsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-50 transition-colors whitespace-nowrap"
                >
                  <span className="inline-flex items-center justify-center w-4 h-4 rounded-sm bg-emerald-600 text-white text-[10px] font-bold leading-none">
                    N
                  </span>
                  <span>네이버 항공권 비교</span>
                  <ExternalLink className="w-3.5 h-3.5 opacity-75" />
                </a>
                <a
                  href={comparisonUrls.skyscannerUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border border-sky-300 bg-white text-sky-800 hover:bg-sky-50 transition-colors whitespace-nowrap"
                >
                  <span className="inline-flex items-center justify-center w-4 h-4 rounded-sm bg-sky-600 text-white text-[10px] font-bold leading-none">
                    S
                  </span>
                  <span>스카이스캐너 비교</span>
                  <ExternalLink className="w-3.5 h-3.5 opacity-75" />
                </a>
              </div>
            </div>

            {verifyError && (
              <div className="p-3 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-800">
                {verifyError}
              </div>
            )}

            {verifyResult && (
              <div
                className={`p-3.5 rounded-md border text-xs space-y-2 ${
                  verifyResult.verified
                    ? 'bg-white border-emerald-200 text-slate-800'
                    : verifyResult.status === 'SOLD_OUT_OR_UNAVAILABLE'
                      ? 'bg-white border-rose-200 text-rose-900'
                      : 'bg-white border-amber-200 text-slate-800'
                }`}
              >
                <div className="font-medium">{verifyResult.message}</div>
                {verifyResult.liveOffers.length > 0 && (
                  <div className="pt-2 border-t border-slate-100 space-y-1.5">
                    <div className="text-[11px] font-semibold text-slate-600">
                      동일 일정 Google Flights 실시간 예약 가능 직항 ({verifyResult.liveOffers.length}건 중 최저가)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {verifyResult.liveOffers.slice(0, 4).map((alt) => {
                        const altSched = getFlightScheduleDisplay(alt);
                        return (
                          <a
                            key={alt.id}
                            href={alt.bookingUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center justify-between gap-2 px-2.5 py-2 rounded border border-slate-200 hover:bg-slate-50 text-xs"
                          >
                            <div className="font-mono text-slate-700 min-w-0">
                              <div className="truncate font-semibold text-slate-900">
                                {alt.flightNumber}
                                {alt.returnFlightNumber ? ` / ${alt.returnFlightNumber}` : ''}
                              </div>
                              <div className="text-[11px] text-slate-600 truncate">
                                가는 {alt.departureTime}→{alt.arrivalTime}
                                {altSched.isRoundtrip
                                  ? ` · 귀국 ${altSched.returnTimeRange ?? '시간 미확인'}`
                                  : ''}
                              </div>
                            </div>
                            <span className="font-mono font-semibold text-blue-700 tabular-nums shrink-0">
                              {formatKrw(alt.listedPrice)} ↗
                            </span>
                          </a>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Stage 4 Card 1: Price History & Booking Timing Advisor */}
          <div className="border border-slate-200 rounded-lg p-5 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                  <TrendingDown className="w-4 h-4 text-blue-700" />
                  <span>가격 추이 기반 예매 타이밍 판단</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">{timing.verdictDetail}</p>
              </div>
              <span
                className={`px-2.5 py-1 text-xs font-semibold rounded border whitespace-nowrap ${
                  timing.verdictTone === 'buy'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : timing.verdictTone === 'watch'
                    ? 'bg-blue-50 border-blue-200 text-blue-800'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                {timing.verdictTitle}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs bg-slate-50 border border-slate-200 rounded-md p-3 font-mono tabular-nums">
              <div>
                <span className="text-slate-500 block font-sans text-[11px]">누적 최저가</span>
                <strong className="text-emerald-700">{formatKrw(timing.minPrice)}</strong>
              </div>
              <div>
                <span className="text-slate-500 block font-sans text-[11px]">추적 평균가</span>
                <strong className="text-slate-900">{formatKrw(timing.avgPrice)}</strong>
              </div>
              <div>
                <span className="text-slate-500 block font-sans text-[11px]">누적 최고가</span>
                <strong className="text-slate-700">{formatKrw(timing.maxPrice)}</strong>
              </div>
            </div>

            {(flight.priceHistory?.length ?? 0) >= 2 &&
              (() => {
                const pts = flight.priceHistory;
                const prices = pts.map((p) => p.priceKrw);
                const minP = Math.min(...prices);
                const maxP = Math.max(...prices);
                const span = Math.max(1, maxP - minP);
                const w = 420;
                const h = 48;
                const poly = pts
                  .map((p, idx) => {
                    const x = pts.length === 1 ? w / 2 : (idx / (pts.length - 1)) * (w - 16) + 8;
                    const y = h - 8 - ((p.priceKrw - minP) / span) * (h - 16);
                    return `${x.toFixed(1)},${y.toFixed(1)}`;
                  })
                  .join(' ');
                return (
                  <div className="space-y-1">
                    <svg
                      viewBox={`0 0 ${w} ${h}`}
                      className="w-full h-12 bg-slate-50/60 border border-slate-100 rounded"
                      aria-label="가격 변동 추이 그래프"
                    >
                      <polyline
                        fill="none"
                        stroke="#1d4ed8"
                        strokeWidth="2"
                        strokeLinejoin="round"
                        strokeLinecap="round"
                        points={poly}
                      />
                    </svg>
                    <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                      <span>{pts[0]?.dateKst}</span>
                      <span>표본 {pts.length}회</span>
                      <span>{pts[pts.length - 1]?.dateKst}</span>
                    </div>
                  </div>
                );
              })()}
          </div>

          {/* Stage 4 Card 2: LCC (Baggage Included) vs FSC 1:1 Comparison */}
          {fscLccComp && (
            <div
              className={`border rounded-lg p-5 space-y-3 ${
                fscLccComp.recommendFsc
                  ? 'border-blue-200 bg-blue-50/30'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                    <Scale className="w-4 h-4 text-blue-700" />
                    <span>LCC(수하물 포함) vs FSC(대형항공사) 1:1 실체감 비교</span>
                  </h3>
                  <p className="text-xs font-medium text-blue-800 mt-0.5">{fscLccComp.headline}</p>
                </div>
                {onSelectFlight && (
                  <button
                    type="button"
                    onClick={() => onSelectFlight(fscLccComp.counterpartOffer)}
                    className="px-2.5 py-1 text-xs font-medium rounded border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    비교 항공편 바로 보기 ({fscLccComp.counterpartOffer.airlineNameKo})
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="rounded-md border border-slate-200 bg-white p-3 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-800">
                      현재 보고 있는 {flight.airlineType}
                    </span>
                    <span className="font-mono text-slate-500">{flight.airlineNameKo}</span>
                  </div>
                  <div className="text-base font-bold font-mono text-slate-900 tabular-nums">
                    {formatKrw(fscLccComp.currentWithBaggagePrice)}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                    {(() => {
                      const s = getFlightScheduleDisplay(flight);
                      return `가는 ${s.outboundSummary}${s.isRoundtrip && s.returnSummary ? ` · 귀국 ${s.returnSummary}` : ''}`;
                    })()}
                  </div>
                </div>

                <div className="rounded-md border border-slate-200 bg-white p-3 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-800">
                      대조 {fscLccComp.counterpartOffer.airlineType} 최저가
                    </span>
                    <span className="font-mono text-slate-500">
                      {fscLccComp.counterpartOffer.airlineNameKo}
                    </span>
                  </div>
                  <div className="text-base font-bold font-mono text-blue-700 tabular-nums">
                    {formatKrw(fscLccComp.counterpartWithBaggagePrice)}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                    {(() => {
                      const s = getFlightScheduleDisplay(fscLccComp.counterpartOffer);
                      return `가는 ${s.outboundSummary}${s.isRoundtrip && s.returnSummary ? ` · 귀국 ${s.returnSummary}` : ''} · ${
                        fscLccComp.dateDiffDays === 0 ? '동일 날짜' : `${fscLccComp.dateDiffDays}일 차이`
                      }`;
                    })()}
                  </div>
                </div>
              </div>

              <p className="text-xs text-slate-600">{fscLccComp.explanation}</p>
            </div>
          )}

          {/* Real-Pay Calculator (Section 9-1) */}
          <div className="border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  검색 최저가 vs 실결제 예상 금액 계산기
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  유류할증료·공항세·수하물 및 조건 충족 카드 할인만 확정 반영합니다.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeBaggageLocal}
                  onChange={(e) => setIncludeBaggageLocal(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                />
                위탁 수하물 포함 계산
              </label>
            </div>

            {/* Card selector */}
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => setSelectedCardId(null)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                  selectedCardId === null
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                최대 확정 할인 자동 적용
              </button>
              {creditCards
                .filter((c) => c.isActive)
                .map((card) => {
                  const assoc = breakdown.associatedCards.find((a) => a.cardId === card.id);
                  return (
                    <button
                      key={card.id}
                      onClick={() => setSelectedCardId(card.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                        selectedCardId === card.id
                          ? 'bg-blue-700 text-white border-blue-700'
                          : assoc
                          ? 'bg-blue-50/70 text-blue-800 border-blue-200 hover:bg-blue-100'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {card.productName}
                      {assoc ? ` · ${assoc.isEligibleChecked ? '할인 적용' : '혜택 연관'}` : ' · 연관 없음'}
                    </button>
                  );
                })}
            </div>

            {breakdown.associatedCards.length > 0 ? (
              <div className="rounded-md border border-blue-200 bg-blue-50/40 p-3 space-y-1.5 text-xs">
                <p className="font-semibold text-blue-900">
                  이 항공편과 연관된 내 보유 카드 ({breakdown.associatedCards.length}개)
                </p>
                {breakdown.associatedCards.map((ac) => (
                  <div
                    key={ac.cardId}
                    className="flex flex-wrap items-center justify-between gap-2 text-slate-700"
                  >
                    <span>
                      <strong className="text-slate-900">{ac.productName}</strong> · {ac.benefitSummary}
                    </span>
                    <span
                      className={`font-medium ${
                        ac.isEligibleChecked ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {ac.isEligibleChecked
                        ? `적용 확인됨 (-${formatKrw(ac.estimatedDiscountKrw)})`
                        : '할인 가능 여부 미체크 (카드·프로모션 탭에서 체크)'}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs text-slate-500">
                현재 등록된 보유 카드 중 이 항공사·노선과 연관된 할인 프로모션이 없습니다.
              </div>
            )}

            <dl className="divide-y divide-slate-100 text-sm">
              <div className="py-2 flex items-center justify-between">
                <dt className="text-slate-600">기본 항공권 운임</dt>
                <dd className="font-mono tabular-nums text-slate-900">{formatKrw(flight.baseFare)}</dd>
              </div>
              <div className="py-2 flex items-center justify-between">
                <dt className="text-slate-600">유류할증료</dt>
                <dd className="font-mono tabular-nums text-slate-900">{formatKrw(flight.fuelSurcharge)}</dd>
              </div>
              <div className="py-2 flex items-center justify-between">
                <dt className="text-slate-600">공항세 및 기타 세금</dt>
                <dd className="font-mono tabular-nums text-slate-900">{formatKrw(flight.airportTaxes)}</dd>
              </div>
              <div className="py-2 flex items-center justify-between font-medium">
                <dt className="text-slate-700">검색 표시 최저가 (세금·유류 포함)</dt>
                <dd className="font-mono tabular-nums text-slate-900">{formatKrw(flight.listedPrice)}</dd>
              </div>
              {breakdown.baggageAddedFee > 0 && (
                <div className="py-2 flex items-center justify-between text-slate-700">
                  <dt>위탁 수하물 추가 비용</dt>
                  <dd className="font-mono tabular-nums">+{formatKrw(breakdown.baggageAddedFee)}</dd>
                </div>
              )}
              {breakdown.couponDiscount > 0 && (
                <div className="py-2 flex items-center justify-between text-emerald-700">
                  <dt>적용 가능 공식 쿠폰 ({breakdown.appliedCouponTitle})</dt>
                  <dd className="font-mono tabular-nums">-{formatKrw(breakdown.couponDiscount)}</dd>
                </div>
              )}
              {breakdown.verifiedCardDiscount > 0 && (
                <div className="py-2 flex items-center justify-between text-emerald-700">
                  <dt>확인된 카드 할인 ({breakdown.appliedCardName})</dt>
                  <dd className="font-mono tabular-nums">-{formatKrw(breakdown.verifiedCardDiscount)}</dd>
                </div>
              )}
              {breakdown.unverifiedEstimatedDiscount > 0 && (
                <div className="py-2 flex items-center justify-between text-amber-700">
                  <dt>미확정 예상 할인 (조건 미충족으로 실결제가 제외)</dt>
                  <dd className="font-mono tabular-nums">참고: -{formatKrw(breakdown.unverifiedEstimatedDiscount)}</dd>
                </div>
              )}
              <div className="pt-3 flex items-center justify-between">
                <div>
                  <dt className="text-base font-semibold text-slate-900">실결제 예상 금액</dt>
                  <dd className="text-[11px] text-slate-500 mt-0.5">
                    {flight.baselineTier === 'insufficient'
                      ? `비교 기준: ${flight.baselineSourceLabel}`
                      : `평소 기준가(${formatKrw(flight.effectiveBaselinePrice)} · ${flight.baselineSourceLabel}) 대비 실결제 ${
                          localRealPayGrade.dealGrade
                        } (${localRealPayGrade.discountRate >= 0 ? `-${localRealPayGrade.discountRate}%` : `+${Math.abs(localRealPayGrade.discountRate)}%`})`}
                  </dd>
                </div>
                <dd className="text-xl font-bold font-mono tabular-nums text-blue-700">
                  {formatKrw(breakdown.estimatedFinalPrice)}
                </dd>
              </div>
            </dl>

            {breakdown.cardConditionWarning && (
              <div className="flex items-start gap-2 p-3 rounded-md bg-amber-50 border border-amber-200 text-xs text-amber-900">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                <span>{breakdown.cardConditionWarning}</span>
              </div>
            )}
          </div>

          {/* Policies & Payment Channel Readiness (Section 9-2) */}
          <div className="border border-slate-200 rounded-lg p-5 space-y-3 text-sm">
            <h3 className="text-sm font-semibold text-slate-900">환불·변경 규정 및 결제 준비 정보</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-slate-500 block">환불 규정</span>
                <span className="text-slate-800 font-medium">{flight.refundPolicy}</span>
              </div>
              <div>
                <span className="text-slate-500 block">일정 변경 규정</span>
                <span className="text-slate-800 font-medium">{flight.changePolicy}</span>
              </div>
              <div>
                <span className="text-slate-500 block">간편결제 지원</span>
                <span className="text-slate-800 font-medium">
                  {airline?.supportsEasyPay.join(' · ') ?? '신용카드'}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">앱 전용 할인 및 비교 기준</span>
                <span className="text-slate-800 font-medium">
                  {airline?.appOnlyDiscount ? '공식 앱 전용 쿠폰 지원' : '웹/앱 동일 운임'} · 평소 평균{' '}
                  {formatKrw(flight.baselineAvgPrice)}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2 pt-2 text-xs text-slate-500">
              <ShieldCheck className="w-4 h-4 text-slate-400 shrink-0" />
              <span>카드 번호·CVC 등 민감한 결제 정보는 저장하지 않으며, 실제 결제는 공식 예약 사이트에서 진행합니다.</span>
            </div>

            <div className="pt-3 border-t border-slate-100 space-y-1.5 text-xs text-slate-600">
              <p className="font-semibold text-slate-800">실제 예약 · 결제 가이드</p>
              <ul className="list-disc pl-4 space-y-1">
                <li>
                  표시 가격은 <strong>{sourceMeta.providerLabel}</strong>에서 수집된 운임이므로, 실제 해당 가격대로 예약하려면{' '}
                  <strong>"{sourceMeta.ctaLabel}"</strong> 링크에서 동일 여정을 먼저 조회하세요.
                </li>
                <li>
                  LCC(에어로케이·티웨이·제주항공 등)나 국내 여행사·카드사 즉시할인 특가는 Google Flights·Aviasales에 반영되지 않거나 높게 표시될 수 있으므로, 위 <strong>"네이버 항공권 비교 · 스카이스캐너 비교"</strong> 또는 아래 <strong>"{airline?.nameKo ?? '항공사'} 공식 사이트"</strong> 버튼으로 실제 최저가를 함께 교차 확인하세요.
                </li>
                <li>
                  신용카드 즉시·청구 할인은 주로 항공사 공식 웹/앱 또는 지정 국내 여행사 결제 시 적용되며, 해외 OTA 결제 시
                  카드 할인과 위탁 수하물 포함 여부를 최종 결제 전 꼭 확인하세요.
                </li>
              </ul>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="sticky bottom-0 bg-white border-t border-slate-200 px-6 py-4 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleWatch}
              disabled={isWatched || adding}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                isWatched
                  ? 'bg-slate-100 text-slate-500 border-slate-200 cursor-default'
                  : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {isWatched ? <Check className="w-4 h-4 text-emerald-600" /> : <BookmarkPlus className="w-4 h-4" />}
              <span>{isWatched ? '관심 노선 등록됨' : adding ? '등록 중...' : '관심 노선 추가'}</span>
            </button>

            {onPinFixedRadar && (
              <button
                type="button"
                onClick={handlePinFixed}
                disabled={isFixedPinned || pinning}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  isFixedPinned
                    ? 'bg-blue-50 text-blue-700 border-blue-200 cursor-default'
                    : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <Pin className="w-3.5 h-3.5" />
                <span>
                  {isFixedPinned
                    ? '이 날짜 고정 추적중'
                    : pinning
                    ? '고정 중...'
                    : '이 일정(날짜)만 가격 추적'}
                </span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {airline?.officialUrl && (
              <a
                href={airline.officialUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <span>{airline.nameKo} 공식 사이트</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
            <a
              href={verifyResult?.googleFlightsUrl ?? flight.bookingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium rounded-lg bg-blue-700 text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
            >
              <span>
                {verifyResult?.googleFlightsUrl
                  ? 'Google Flights에서 예약 확인'
                  : sourceMeta.ctaLabel}
              </span>
              <ExternalLink className="w-4 h-4" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
