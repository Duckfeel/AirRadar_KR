import { ArrowDownRight, ArrowRight, Compass, Newspaper, Plane, PlaneTakeoff, Radar, RefreshCw, TrendingDown } from 'lucide-react';
import {
  Country,
  CustomRadarRule,
  DepartureAirportCode,
  EnrichedFlightOffer,
  IntegrationStatus,
  LccPromoFeedItem,
  PromoNewsItem,
  SearchLog,
} from '../types/flight';
import {
  UnexpectedDealRecommendation,
  formatKrw,
  getBookingSourceMeta,
  getFlightScheduleDisplay,
} from '../utils/flightCalc';
import { DealGradeTag, ReliabilityLabel } from './GradeBadge';

interface DashboardViewProps {
  offers: EnrichedFlightOffer[];
  countries: Country[];
  allCountries?: Country[];
  excludedCountryCodes?: string[];
  unexpectedDeals: UnexpectedDealRecommendation[];
  promoNews: PromoNewsItem[];
  lastPromoScanAtKst?: string;
  lccMonitorFeeds?: LccPromoFeedItem[];
  lastLccScanAtKst?: string;
  promoScanning: boolean;
  lccScanning?: boolean;
  customRadars?: CustomRadarRule[];
  searchLogs: SearchLog[];
  integrationStatus: IntegrationStatus;
  minDaysUntilDeparture?: number;
  onSelectFlight: (flight: EnrichedFlightOffer) => void;
  onSelectMatchedOffer: (offerId: string) => void;
  onNavigateCountry: (countryCode: string) => void;
  onNavigateAirport: (airport: DepartureAirportCode) => void;
  onNavigateExplorer: () => void;
  onNavigatePromos: () => void;
  onNavigateWatchlist?: () => void;
  onScanPromos: () => Promise<void>;
  onScanLccPromos?: () => Promise<void>;
}

export function DashboardView({
  offers,
  countries,
  allCountries,
  excludedCountryCodes = [],
  unexpectedDeals,
  promoNews,
  lastPromoScanAtKst,
  lccMonitorFeeds = [],
  lastLccScanAtKst,
  promoScanning,
  lccScanning = false,
  customRadars = [],
  searchLogs,
  integrationStatus,
  minDaysUntilDeparture = 10,
  onSelectFlight,
  onSelectMatchedOffer,
  onNavigateCountry,
  onNavigateAirport,
  onNavigateExplorer,
  onNavigatePromos,
  onNavigateWatchlist,
  onScanPromos,
  onScanLccPromos,
}: DashboardViewProps) {
  const excludedSet = new Set(excludedCountryCodes.map((c) => c.trim().toUpperCase()).filter(Boolean));
  for (const c of allCountries ?? countries) {
    if (!c.isActive) excludedSet.add(c.code.toUpperCase());
  }
  const activeOffers = offers.filter((o) => !excludedSet.has(o.countryCode.toUpperCase()));
  const roundtripOffers = activeOffers.filter((o) => o.tripType === 'roundtrip');
  const uniqueRoutesCount = new Set(activeOffers.map((o) => `${o.departureAirport}-${o.arrivalCityCode}`)).size;

  const gradeCounts = {
    S: roundtripOffers.filter((o) => o.dealGrade === 'S급').length,
    A: roundtripOffers.filter((o) => o.dealGrade === 'A급').length,
    B: roundtripOffers.filter((o) => o.dealGrade === 'B급').length,
    C: roundtripOffers.filter((o) => o.dealGrade === 'C급').length,
  };

  const cheapestOverall = [...roundtripOffers].sort((a, b) => a.listedPrice - b.listedPrice)[0];
  const recentDrops = [...roundtripOffers]
    .filter((o) => o.recentDropRate > 0)
    .sort((a, b) => b.recentDropRate - a.recentDropRate)
    .slice(0, 6);

  const newlyDiscoveredDeals = [...roundtripOffers]
    .filter((o) => o.dealGrade === 'S급' || o.dealGrade === 'A급')
    .sort((a, b) => b.discountRate - a.discountRate)
    .slice(0, 4);

  const airports: { code: DepartureAirportCode; label: string }[] = [
    { code: 'ICN', label: '인천국제공항 (ICN)' },
    { code: 'GMP', label: '김포국제공항 (GMP)' },
    { code: 'CJJ', label: '청주국제공항 (CJJ)' },
    { code: 'PUS', label: '김해국제공항 (PUS)' },
  ];

  const airportCheapest = airports.map((ap) => {
    const apOffers = roundtripOffers
      .filter((o) => o.departureAirport === ap.code)
      .sort((a, b) => a.listedPrice - b.listedPrice);
    return {
      ...ap,
      routeCount: new Set(apOffers.map((o) => o.arrivalCityCode)).size,
      best: apOffers[0] ?? null,
    };
  });

  const countrySummaries = countries
    .filter((c) => c.isActive && !excludedSet.has(c.code.toUpperCase()))
    .map((country) => {
      const countryOffers = roundtripOffers
        .filter((o) => o.countryCode.toUpperCase() === country.code.toUpperCase())
        .sort((a, b) => a.listedPrice - b.listedPrice);
      const best = countryOffers[0] ?? null;
      const cityCount = new Set(countryOffers.map((o) => o.arrivalCityCode)).size;
      return { country, best, cityCount };
    })
    .sort((a, b) => (a.best?.listedPrice ?? 9999999) - (b.best?.listedPrice ?? 9999999));

  const lastLog = searchLogs[0];

  const liveOfferCount = activeOffers.filter((o) => !o.isTestData).length;
  const excludedLabels = Array.from(excludedSet).map((code) => {
    const found = (allCountries ?? countries).find((c) => c.code.toUpperCase() === code);
    return found ? `${found.nameKo}(${code})` : code;
  });

  return (
    <div className="space-y-8">
      {/* Honest Data Source Notice */}
      {integrationStatus.activeMode === 'TEST_DATA' ? (
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
          <div>
            <span className="font-semibold text-slate-900">실시간 API 대기 상태</span>
            <span className="mx-2 text-slate-300">|</span>
            <span>
              TRAVELPAYOUTS_TOKEN(무료·하루 2회 탐색) 또는 SERPAPI_KEY(월 250회 무료) 환경변수를 연동한 뒤 상단의 &apos;전체 탐색 실행&apos;을 누르면 실시간 직항 항공권이 수집됩니다.
            </span>
          </div>
          <span className="font-mono text-slate-500 whitespace-nowrap">
            기준일(KST): {integrationStatus.todayKst}
          </span>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
          <div>
            <span className="font-semibold text-emerald-800">무료 실시간 API 연동 중</span>
            <span className="mx-2 text-slate-300">|</span>
            <span>
              {integrationStatus.travelpayoutsConfigured ? 'Travelpayouts (하루 2회 무료 탐색)' : ''}
              {integrationStatus.travelpayoutsConfigured && integrationStatus.serpapiConfigured ? ' · ' : ''}
              {integrationStatus.serpapiConfigured ? 'SerpApi Google Flights (정밀 검증)' : ''}
            </span>
            <span className="mx-2 text-slate-300">|</span>
            <span className="font-mono tabular-nums text-slate-700">
              실시간 {liveOfferCount}건 (100% 실시간 탐색 데이터)
            </span>
          </div>
          <span className="font-mono text-slate-500 whitespace-nowrap">
            기준일(KST): {integrationStatus.todayKst}
          </span>
        </div>
      )}

      {/* Top 4 KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500">현재 탐색 직항 노선</p>
          <p className="mt-2 text-2xl font-bold font-display text-slate-900 tabular-nums">
            {uniqueRoutesCount}개 노선
          </p>
          <p className="mt-1 text-xs text-slate-500">
            인천·김포·청주·김해 출발 · {Math.max(10, minDaysUntilDeparture)}일 이후 직항만
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500">S / A / B / C급 특가 현황</p>
          <p className="mt-2 text-2xl font-bold font-display text-slate-900 tabular-nums">
            S {gradeCounts.S} · A {gradeCounts.A} · B {gradeCounts.B}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            C급 {gradeCounts.C}건 포함 총 {gradeCounts.S + gradeCounts.A + gradeCounts.B + gradeCounts.C}건 특가
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500">가장 저렴한 해외 직항 (왕복)</p>
          {cheapestOverall ? (
            <>
              <button
                onClick={() => onSelectFlight(cheapestOverall)}
                className="mt-2 text-left group"
              >
                <p className="text-2xl font-bold font-mono text-blue-700 tabular-nums group-hover:underline">
                  {formatKrw(cheapestOverall.listedPrice)}
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  {cheapestOverall.departureAirport} → {cheapestOverall.cityNameKo} · {cheapestOverall.airlineNameKo}
                </p>
                {(() => {
                  const s = getFlightScheduleDisplay(cheapestOverall);
                  return (
                    <div className="mt-1 space-y-0.5 text-[11px] font-mono text-slate-500 tabular-nums">
                      <p>가는 {s.outboundSummary}</p>
                      {s.isRoundtrip && s.returnSummary && <p>귀국 {s.returnSummary}</p>}
                    </div>
                  );
                })()}
              </button>
            </>
          ) : (
            <p className="mt-2 text-sm text-slate-500">검색 결과 없음</p>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500">최근 가격 수집 업데이트</p>
          <p className="mt-2 text-lg font-semibold font-mono text-slate-900 tabular-nums">
            {lastLog ? lastLog.executedAtKst.replace(' KST', '') : '-'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {lastLog ? `${lastLog.mode} · ${lastLog.source}` : '대기 중'}
          </p>
        </div>
      </div>

      {/* Custom Radar + Korean 7 LCC Official Monitor Quick Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
              <Radar className="w-4 h-4 text-blue-700" />
              <span>내 조건 · 특정 날짜 맞춤 레이더</span>
            </h2>
            <p className="text-xs text-slate-600 tabular-nums">
              활성 레이더{' '}
              <strong className="font-mono text-slate-900">
                {customRadars.filter((r) => r.isActive).length}개
              </strong>
              {' · '}목표가 도달{' '}
              <strong className="font-mono text-emerald-700">
                {
                  customRadars.filter(
                    (r) =>
                      r.isActive &&
                      typeof r.lastMatchedPriceKrw === 'number' &&
                      r.lastMatchedPriceKrw <= r.targetPriceKrw
                  ).length
                }
                건
              </strong>
              {customRadars.some((r) => r.lastMatchedSummary) && (
                <span className="ml-1.5 text-slate-500">
                  ({customRadars.find((r) => r.isActive && r.lastMatchedSummary)?.name})
                </span>
              )}
            </p>
          </div>
          {onNavigateWatchlist && (
            <button
              type="button"
              onClick={onNavigateWatchlist}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100 whitespace-nowrap shrink-0"
            >
              <span>맞춤 레이더 관리</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
              <Plane className="w-4 h-4 text-blue-700" />
              <span>국내 7대 LCC 공홈 특가 모니터</span>
            </h2>
            <p className="text-xs text-slate-600 tabular-nums">
              {lccMonitorFeeds.length === 0 ? (
                '아직 7대 LCC 공홈 직접 점검이 실행되지 않았습니다.'
              ) : (
                <>
                  공홈 직접 감지{' '}
                  <strong className="font-mono text-emerald-700">
                    {lccMonitorFeeds.filter((f) => f.status === '공홈 직접 감지').length}곳
                  </strong>
                  {' · '}공식 공지·기사 연동{' '}
                  <strong className="font-mono text-blue-700">
                    {lccMonitorFeeds.filter((f) => f.status === '공식 공지·기사 연동').length}곳
                  </strong>
                  {lastLccScanAtKst && (
                    <span className="ml-1.5 font-mono text-[11px] text-slate-400">
                      ({lastLccScanAtKst})
                    </span>
                  )}
                </>
              )}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onScanLccPromos && (
              <button
                type="button"
                onClick={() => onScanLccPromos()}
                disabled={lccScanning}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${lccScanning ? 'animate-spin' : ''}`} />
                <span>{lccScanning ? '점검 중...' : 'LCC 점검'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onNavigatePromos}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
            >
              <span>공홈 모니터</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </section>
      </div>

      {/* Promo News RSS + Real Fare Cross-Verification Summary */}
      {(() => {
        const verifiedPromos = promoNews
          .filter((p) => p.verificationStatus === '실제 특가 확인됨')
          .slice(0, 3);
        const nonExcludedCount = promoNews.filter((p) => p.verificationStatus !== '제외 국가').length;
        return (
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                  <Newspaper className="w-4 h-4 text-blue-700" />
                  <span>실시간 항공사 특가 기사 · 실좌석 교차 검증</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  최신 행사 뉴스에서 추출한 노선·기간과 실제 운임을 대조한 결과입니다.
                  {lastPromoScanAtKst && (
                    <span className="ml-2 font-mono text-slate-400">
                      (마지막 점검: {lastPromoScanAtKst})
                    </span>
                  )}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onScanPromos()}
                  disabled={promoScanning}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${promoScanning ? 'animate-spin' : ''}`} />
                  <span>{promoScanning ? '행사 점검 중...' : '행사 뉴스 점검'}</span>
                </button>
                <button
                  type="button"
                  onClick={onNavigatePromos}
                  className="text-xs font-medium text-blue-700 hover:text-blue-800 inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <span>전체 기사 보기 ({nonExcludedCount})</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {verifiedPromos.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {verifiedPromos.map((p) => (
                  <div
                    key={p.id}
                    className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/70 flex flex-col justify-between gap-2.5"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-slate-900">{p.airlineNameKo}</span>
                        <span className="font-semibold text-emerald-700">
                          {p.matchedDealGrade ?? '특가 확인'}
                        </span>
                      </div>
                      <p className="mt-1 text-xs font-medium text-slate-900 line-clamp-2">
                        {p.title}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-500">{p.verificationSummary}</p>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70 text-[11px]">
                      <span className="font-mono text-slate-500">{p.publishedAtKst} · {p.sourceName}</span>
                      {p.matchedBestOfferId && (
                        <button
                          type="button"
                          onClick={() => onSelectMatchedOffer(p.matchedBestOfferId!)}
                          className="font-semibold text-blue-700 hover:underline whitespace-nowrap"
                        >
                          항공편 확인 →
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg px-4 py-3">
                {promoNews.length === 0
                  ? '우측 [행사 뉴스 점검] 버튼을 누르면 구글 뉴스 RSS에서 최신 항공사 프로모션 기사를 수집하고 실제 항공권과 교차 검증합니다.'
                  : `수집된 행사 기사 ${nonExcludedCount}건 중 현재 조건에서 S~C급 실운임 특가로 확인된 노선을 대조했습니다. 전체 목록은 [전체 기사 보기]에서 확인하세요.`}
              </div>
            )}
          </section>
        );
      })()}

      {/* Unexpected Cheap Destination Recommender (Section 3-3) */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
              <Compass className="w-5 h-5 text-blue-700" />
              <span>예상하지 못한 저렴한 대체 목적지 추천</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              제외 국가를 뺀 탐색 대상 국가 중 주요 인기 도시 운임이 높을 때, 실제 수집된 직항 운임을 비교 추천합니다.
              {excludedLabels.length > 0 && (
                <span className="ml-1.5 text-rose-700 font-medium">
                  (제외 적용 중: {excludedLabels.join(', ')})
                </span>
              )}
            </p>
          </div>
          <button
            onClick={onNavigateExplorer}
            className="text-xs font-medium text-blue-700 hover:text-blue-800 inline-flex items-center gap-1 whitespace-nowrap"
          >
            <span>전체 노선 비교하기</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {(() => {
          const activeCountrySet = new Set(
            countries
              .filter((c) => c.isActive && !excludedSet.has(c.code.toUpperCase()))
              .map((c) => c.code.toUpperCase())
          );
          const visibleUnexpectedDeals = unexpectedDeals.filter((rec) => {
            const code = rec.countryCode.toUpperCase();
            return !excludedSet.has(code) && activeCountrySet.has(code);
          });
          if (visibleUnexpectedDeals.length === 0) {
            return (
              <div className="bg-white border border-slate-200 rounded-lg p-6 text-center text-xs text-slate-500">
                현재 탐색 대상 국가(제외 국가 반영) 기준에서 주요 도시 대비 15% 이상 저렴한 대체 직항 추천 노선이 없습니다.
              </div>
            );
          }
          return (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {visibleUnexpectedDeals.slice(0, 3).map((rec) => {
                const f = rec.recommendedOffer;
                const sourceMeta = getBookingSourceMeta(f.bookingUrl, f.dataSource, f.isTestData);
                return (
                  <div
                    key={f.id}
                    onClick={() => onSelectFlight(f)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') onSelectFlight(f);
                    }}
                    className="bg-white border border-slate-200 rounded-lg p-5 hover:border-blue-400 transition-colors cursor-pointer flex flex-col justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs text-slate-500">
                          {rec.countryNameKo} · {rec.benchmarkCityNameKo}({formatKrw(rec.benchmarkPrice)}) 대비
                        </span>
                        <DealGradeTag grade={f.dealGrade} discountRate={f.discountRate} />
                      </div>
                      <h3 className="mt-2 text-base font-semibold text-slate-900">
                        {f.departureAirport} → {f.cityNameKo} ({f.arrivalAirportCode})
                      </h3>
                      {(() => {
                        const s = getFlightScheduleDisplay(f);
                        return (
                          <div className="mt-1 text-xs font-mono text-slate-700 tabular-nums space-y-0.5">
                            <p>가는 {s.outboundSummary}</p>
                            {s.isRoundtrip && s.returnSummary && (
                              <p className="text-slate-600">귀국 {s.returnSummary}</p>
                            )}
                          </div>
                        );
                      })()}
                      <p className="mt-0.5 text-xs text-slate-500">
                        {f.airlineNameKo} ({f.flightNumber}) · 직항 · {f.checkedBaggageSpec}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-400">
                        출처: {sourceMeta.provider === 'google_flights' ? 'Google Flights 실시간' : sourceMeta.provider === 'aviasales' ? 'Aviasales 캐시' : sourceMeta.providerLabel}
                        {sourceMeta.cacheDateText ? ` (${sourceMeta.cacheDateText})` : ''}
                      </p>
                      {f.realPay.associatedCards.length > 0 && (
                        <p className="mt-1 text-[11px] font-medium text-blue-700">
                          보유 카드 연관: {f.realPay.associatedCards.map((c) => c.productName).join(', ')}
                        </p>
                      )}
                    </div>

                    <div className="pt-3 border-t border-slate-100 flex items-end justify-between gap-2">
                      <div>
                        <span className="text-xs text-emerald-700 font-medium block tabular-nums">
                          -{formatKrw(rec.savingsAmount)} ({rec.savingsPercent}% 저렴)
                        </span>
                        <span className="text-xl font-bold font-mono text-slate-900 tabular-nums">
                          {formatKrw(f.listedPrice)}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-[11px] text-slate-500 block">카드 실결제 예상</span>
                        <span className="text-sm font-semibold font-mono text-blue-700 tabular-nums">
                          {formatKrw(f.realPay.estimatedFinalPrice)}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })()}
      </section>

      {/* Departure Airport Comparison (ICN / GMP / CJJ / PUS) */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
          <PlaneTakeoff className="w-5 h-5 text-slate-700" />
          <span>출발 공항별 최저가 비교 (인천 · 김포 · 청주 · 김해)</span>
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {airportCheapest.map((ap) => (
            <div
              key={ap.code}
              className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-3"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">{ap.label}</h3>
                <span className="text-xs text-slate-500 tabular-nums">{ap.routeCount}개 도시</span>
              </div>
              {ap.best ? (
                <div className="flex items-end justify-between gap-2">
                  <div>
                    <p className="text-xl font-bold font-mono text-slate-900 tabular-nums">
                      {formatKrw(ap.best.listedPrice)}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                      {(() => {
                        const s = getFlightScheduleDisplay(ap.best);
                        return (
                          <>
                            {ap.best.cityNameKo} · {ap.best.airlineNameKo}
                            <span className="block">가는 {s.outboundSummary}</span>
                            {s.isRoundtrip && s.returnSummary && (
                              <span className="block">귀국 {s.returnSummary}</span>
                            )}
                          </>
                        );
                      })()}
                    </p>
                  </div>
                  <button
                    onClick={() => onNavigateAirport(ap.code)}
                    className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    공항별 보기
                  </button>
                </div>
              ) : (
                <p className="text-xs text-slate-500">검색 결과 없음</p>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Country Deal Cards (Section 10 Screen 1) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-slate-900">국가별 직항 특가 현황</h2>
          <span className="text-xs text-slate-500">카드를 클릭하면 해당 국가 전체 노선으로 이동합니다</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {countrySummaries.map(({ country, best, cityCount }) => (
            <button
              key={country.code}
              onClick={() => onNavigateCountry(country.code)}
              className="bg-white border border-slate-200 rounded-lg p-4 text-left hover:border-blue-400 transition-colors flex flex-col justify-between gap-3"
            >
              <div className="flex items-center justify-between gap-2 w-full">
                <span className="text-sm font-semibold text-slate-900">{country.nameKo}</span>
                <span className="text-xs text-slate-500 tabular-nums">{cityCount}개 도시</span>
              </div>
              {best ? (
                <div>
                  <p className="text-lg font-bold font-mono text-slate-900 tabular-nums">
                    {formatKrw(best.listedPrice)}
                  </p>
                  <div className="mt-1 flex items-center justify-between gap-1 text-xs text-slate-500">
                    <span className="truncate">
                      {best.departureAirport}→{best.cityNameKo}
                    </span>
                    <DealGradeTag grade={best.dealGrade} />
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-400">가격 확인 불가</p>
              )}
            </button>
          ))}
        </div>
      </section>

      {/* Two-Column: Newly Discovered Deals + Recent Price Drops */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">새롭게 발견된 주요 특가 (S/A급)</h2>
            <span className="text-xs text-slate-500">왕복 기준</span>
          </div>
          <div className="divide-y divide-slate-100">
            {newlyDiscoveredDeals.map((offer) => (
              <button
                key={offer.id}
                onClick={() => onSelectFlight(offer)}
                className="w-full px-5 py-3.5 text-left hover:bg-slate-50 transition-colors flex items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900 truncate">
                      {offer.departureAirport} → {offer.cityNameKo} ({offer.countryNameKo})
                    </span>
                    <DealGradeTag grade={offer.dealGrade} discountRate={offer.discountRate} />
                  </div>
                  <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                    {(() => {
                      const s = getFlightScheduleDisplay(offer);
                      return `${offer.airlineNameKo} · 가는 ${s.outboundSummary}${
                        s.isRoundtrip && s.returnSummary ? ` · 귀국 ${s.returnSummary}` : ''
                      } · ${offer.checkedBaggageSpec} · `;
                    })()}
                    <ReliabilityLabel reliability={offer.reliability} />
                  </p>
                  {offer.realPay.associatedCards.length > 0 && (
                    <p className="text-[11px] font-medium text-blue-700 mt-0.5 truncate">
                      보유 카드 연관: {offer.realPay.associatedCards.map((c) => c.productName).join(', ')}
                    </p>
                  )}
                </div>
                <div className="text-right shrink-0">
                  <p className="text-sm font-bold font-mono text-slate-900 tabular-nums">
                    {formatKrw(offer.listedPrice)}
                  </p>
                  <p className="text-[11px] font-mono text-blue-700 tabular-nums">
                    실결제 {formatKrw(offer.realPay.estimatedFinalPrice)}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
              <TrendingDown className="w-4 h-4 text-emerald-700" />
              <span>최근 가격이 급락한 노선</span>
            </h2>
            <span className="text-xs text-slate-500">직전 스캔 대비</span>
          </div>
          <div className="divide-y divide-slate-100">
            {recentDrops.map((offer) => (
              <button
                key={offer.id}
                onClick={() => onSelectFlight(offer)}
                className="w-full px-5 py-3.5 text-left hover:bg-slate-50 transition-colors flex items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 truncate">
                    {offer.departureAirport} → {offer.cityNameKo} ({offer.airlineNameKo})
                  </p>
                  <p className="text-xs text-slate-500 mt-1 tabular-nums">
                    이전 {formatKrw(offer.previousPrice)} → 현재 {formatKrw(offer.listedPrice)}
                    {(() => {
                      const s = getFlightScheduleDisplay(offer);
                      return (
                        <span className="block font-mono mt-0.5">
                          가는 {s.outboundSummary}
                          {s.isRoundtrip && s.returnSummary ? ` · 귀국 ${s.returnSummary}` : ''}
                        </span>
                      );
                    })()}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <span className="inline-flex items-center gap-0.5 text-xs font-semibold font-mono text-emerald-700 tabular-nums">
                    <ArrowDownRight className="w-3.5 h-3.5" />
                    -{offer.recentDropRate.toFixed(1)}%
                  </span>
                  <p className="text-xs text-slate-500 font-mono tabular-nums">
                    -{formatKrw(offer.recentDropAmount)}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
