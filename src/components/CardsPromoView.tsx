import {
  CheckCircle2,
  CreditCard as CardIcon,
  ExternalLink,
  Newspaper,
  Plane,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { Airline, CreditCard, LccPromoFeedItem, PromoNewsItem, Promotion } from '../types/flight';
import { formatKrw, getCardMatchedPromotions } from '../utils/flightCalc';

const POPULAR_CARD_PRESETS: Array<{ issuer: string; productName: string }> = [
  { issuer: 'KB국민카드', productName: 'KB국민 위시 트래블 카드' },
  { issuer: '삼성카드', productName: '삼성 iD GLOBAL 카드' },
  { issuer: '현대카드', productName: '현대카드 M EDITION3' },
  { issuer: '신한카드', productName: '신한 SOL트래블 카드' },
  { issuer: '하나카드', productName: '하나 트래블로그 카드' },
  { issuer: '우리카드', productName: '우리 위비트래블 카드' },
];

interface CardsPromoViewProps {
  cards: CreditCard[];
  promotions: Promotion[];
  promoNews: PromoNewsItem[];
  lastPromoScanAtKst?: string;
  lccMonitorFeeds?: LccPromoFeedItem[];
  lastLccScanAtKst?: string;
  promoScanning: boolean;
  lccScanning?: boolean;
  serpapiConfigured: boolean;
  airlines: Airline[];
  onAddCard: (card: Partial<CreditCard>) => Promise<void>;
  onUpdateCard: (id: string, patch: Partial<CreditCard>) => Promise<void>;
  onDeleteCard: (id: string) => Promise<void>;
  onScanPromos: (verifyLiveSeats: boolean) => Promise<void>;
  onScanLccPromos?: () => Promise<void>;
  onTogglePromoVerified: (id: string, isVerifiedOnFare: boolean) => Promise<void>;
  onDeletePromo: (id: string) => Promise<void>;
  onSelectMatchedOffer: (offerId: string) => void;
}

export function CardsPromoView({
  cards,
  promotions,
  promoNews,
  lastPromoScanAtKst,
  lccMonitorFeeds = [],
  lastLccScanAtKst,
  promoScanning,
  lccScanning = false,
  serpapiConfigured,
  airlines,
  onAddCard,
  onUpdateCard,
  onDeleteCard,
  onScanPromos,
  onScanLccPromos,
  onTogglePromoVerified,
  onDeletePromo,
  onSelectMatchedOffer,
}: CardsPromoViewProps) {
  const [issuer, setIssuer] = useState('KB국민카드');
  const [productName, setProductName] = useState('');

  const [verifyLiveSeats, setVerifyLiveSeats] = useState(false);
  const [newsFilter, setNewsFilter] = useState<'ALL' | 'VERIFIED_ONLY' | 'HIDE_EXCLUDED'>(
    'HIDE_EXCLUDED'
  );

  const airlineMap = new Map(airlines.map((a) => [a.code, a]));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!productName.trim()) return;
    await onAddCard({
      issuer,
      productName: productName.trim(),
    });
    setProductName('');
  };

  const visiblePromoNews = promoNews.filter((item) => {
    if (newsFilter === 'VERIFIED_ONLY') {
      return item.verificationStatus === '실제 특가 확인됨';
    }
    if (newsFilter === 'HIDE_EXCLUDED') {
      return item.verificationStatus !== '제외 국가';
    }
    return true;
  });

  const verifiedDealCount = promoNews.filter((n) => n.verificationStatus === '실제 특가 확인됨').length;
  const regularMatchCount = promoNews.filter((n) => n.verificationStatus === '시세 일치(일반)').length;

  return (
    <div className="space-y-8">
      {/* Security Disclaimer */}
      <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex items-center gap-2.5 text-xs text-slate-600">
        <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0" />
        <span>
          카드 번호, CVC, 비밀번호 등 민감한 결제 정보는 일절 수집·저장하지 않습니다. 보유 카드 종류만 등록하면 진행 중인 항공권 할인·프로모션 연관 여부를 자동으로 대조합니다.
        </span>
      </div>

      {/* Owned Credit Cards Registration & Promo Eligibility */}
      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
            <CardIcon className="w-5 h-5 text-blue-700" />
            <span>내 보유 카드 등록 및 할인·프로모션 혜택 확인</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            보유 중인 카드만 간단히 등록하세요. 해당 카드와 연관된 항공사 프로모션·할인 혜택이 있을 때만 추가 혜택 안내와 할인 가능 여부 체크가 표시되며, 탐색 목록의 항공권에도 연관 표시가 자동으로 연동됩니다.
          </p>
        </div>

        {/* Simple Owned-Card Registration Form (Issuer + Card Name only) */}
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-slate-200 rounded-lg p-5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">보유 카드 간편 등록</h3>
            <span className="text-[11px] text-slate-500">
              카드사·상품명만 등록하면 진행 중인 제휴 혜택과 자동 매칭됩니다.
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <label className="text-xs text-slate-600 sm:col-span-3">
              <span className="block mb-1 font-medium">카드사</span>
              <select
                value={issuer}
                onChange={(e) => setIssuer(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
              >
                <option value="KB국민카드">KB국민카드</option>
                <option value="삼성카드">삼성카드</option>
                <option value="현대카드">현대카드</option>
                <option value="신한카드">신한카드</option>
                <option value="하나카드">하나카드</option>
                <option value="우리카드">우리카드</option>
                <option value="롯데카드">롯데카드</option>
                <option value="비씨카드">비씨카드</option>
                <option value="NH농협카드">NH농협카드</option>
              </select>
            </label>
            <label className="text-xs text-slate-600 sm:col-span-6">
              <span className="block mb-1 font-medium">보유 카드 상품명</span>
              <input
                type="text"
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                placeholder="예: KB국민 위시 트래블 / 삼성 taptap O / 신한 SOL트래블"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
              />
            </label>
            <div className="sm:col-span-3">
              <button
                type="submit"
                disabled={!productName.trim()}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>보유 카드로 등록</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-[11px] text-slate-500 mr-1">자주 쓰는 카드 빠른 선택:</span>
            {POPULAR_CARD_PRESETS.map((preset) => (
              <button
                key={preset.productName}
                type="button"
                onClick={() => {
                  setIssuer(preset.issuer);
                  setProductName(preset.productName);
                }}
                className="px-2 py-1 text-[11px] rounded border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 whitespace-nowrap"
              >
                {preset.productName}
              </button>
            ))}
          </div>
        </form>

        {/* Registered Owned Cards Grid */}
        {cards.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-xs text-slate-500">
            아직 등록된 보유 카드가 없습니다. 위 입력란에 보유 중인 카드사·상품명을 등록해 주세요.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {cards.map((card) => {
              const matchedPromos = getCardMatchedPromotions(card, promotions);
              const hasDirectCardBenefit = card.discountRatePercent > 0;
              const hasAnyBenefit = hasDirectCardBenefit || matchedPromos.length > 0;
              const primaryPromo = matchedPromos[0];
              const isEligibleChecked =
                card.prevMonthReqMet &&
                (card.isVerified || Boolean(primaryPromo?.isVerifiedOnFare));

              return (
                <div
                  key={card.id}
                  className={`bg-white border rounded-lg p-5 flex flex-col justify-between gap-4 ${
                    card.isActive ? 'border-slate-200' : 'border-slate-200 opacity-60'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-xs font-medium text-slate-500">{card.issuer}</span>
                        <h3 className="text-base font-semibold text-slate-900 mt-0.5">
                          {card.productName}
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteCard(card.id)}
                        className="p-1 text-slate-400 hover:text-rose-600 rounded"
                        aria-label="보유 카드 삭제"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Conditional Benefit / Promo Display */}
                    {hasAnyBenefit ? (
                      <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-3.5 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-800">
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>받을 수 있는 할인 · 프로모션 있음</span>
                          </span>
                          {hasDirectCardBenefit && (
                            <span className="font-mono text-xs font-bold text-blue-700">
                              {card.discountRatePercent}% {card.discountMethod}
                            </span>
                          )}
                        </div>

                        {hasDirectCardBenefit && (
                          <div className="text-xs text-slate-700 space-y-0.5">
                            <div className="font-medium">
                              혜택: {card.discountRatePercent}% {card.discountMethod}
                              {card.discountCapKrw > 0 && ` (최대 ${formatKrw(card.discountCapKrw)})`}
                              {card.minSpendKrw > 0 && ` · 최소 ${formatKrw(card.minSpendKrw)}`}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              대상 항공사:{' '}
                              {card.applicableAirlines.includes('ALL')
                                ? '전 항공사'
                                : card.applicableAirlines.join(', ')}{' '}
                              · {card.applicableChannel}
                            </div>
                            {card.promoPeriod && card.promoPeriod !== '-' && (
                              <div className="text-[11px] font-mono text-slate-500">
                                기간: {card.promoPeriod}
                              </div>
                            )}
                          </div>
                        )}

                        {matchedPromos.length > 0 && (
                          <div className="pt-2 border-t border-blue-200/70 space-y-1.5">
                            {matchedPromos.slice(0, 2).map((mp) => (
                              <div key={mp.id} className="text-[11px] text-slate-700">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-medium truncate">{mp.title}</span>
                                  <a
                                    href={mp.officialUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-blue-700 hover:underline shrink-0 inline-flex items-center gap-0.5"
                                  >
                                    <span>확인</span>
                                    <ExternalLink className="w-2.5 h-2.5" />
                                  </a>
                                </div>
                                <div className="text-slate-500">{mp.discountText}</div>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Eligibility Check only shown when promo/benefit exists */}
                        <div className="pt-2 border-t border-blue-200/70 space-y-1.5">
                          <label className="flex items-center justify-between gap-2 cursor-pointer text-xs">
                            <span className="font-medium text-slate-800">
                              할인 가능 여부 체크 (전월 실적·응모 조건 충족)
                            </span>
                            <input
                              type="checkbox"
                              checked={isEligibleChecked}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                onUpdateCard(card.id, {
                                  prevMonthReqMet: checked,
                                  isVerified: checked,
                                  prevMonthReqText: checked
                                    ? '사용자 확인: 할인 조건 충족 (실결제가 반영)'
                                    : '할인 조건 미충족/미확인',
                                });
                              }}
                              className="rounded border-slate-300 text-blue-700"
                            />
                          </label>
                          <p className="text-[11px] text-slate-500">
                            {isEligibleChecked
                              ? '체크됨: 연관 항공권의 실결제 예상가에 이 카드 할인이 반영됩니다.'
                              : '미체크: 항공권에는 연관 혜택으로만 안내되며 확정 할인가에서는 제외됩니다.'}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-500">
                        현재 이 카드와 연동된 진행 중 항공권 할인·프로모션이 없습니다. 새 제휴 혜택이나 특가 기사가 감지되면 자동으로 표시됩니다.
                      </div>
                    )}
                  </div>

                  <div className="pt-3 border-t border-slate-100 text-xs">
                    <label className="flex items-center justify-between cursor-pointer">
                      <span className="text-slate-700">항공권 탐색 시 이 보유 카드 연관 표시</span>
                      <input
                        type="checkbox"
                        checked={card.isActive}
                        onChange={(e) => onUpdateCard(card.id, { isActive: e.target.checked })}
                        className="rounded border-slate-300 text-blue-700"
                      />
                    </label>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Korean 7 LCC Official Promotion Direct Monitor */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
              <Plane className="w-5 h-5 text-blue-700" />
              <span>국내 7대 LCC 공홈 특가·이벤트 직접 모니터</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              에어로케이·제주항공·티웨이·진에어·이스타·에어서울·에어부산 공식 이벤트 페이지를 직접 탐지하고, 봇 차단(WAF) 구간의 경우 항공사별 공식 보도·특가 피드로 보완 연결합니다.
            </p>
          </div>

          <div className="flex items-center gap-3">
            {lastLccScanAtKst && (
              <span className="text-[11px] font-mono text-slate-500">
                최근 점검: {lastLccScanAtKst}
              </span>
            )}
            {onScanLccPromos && (
              <button
                type="button"
                onClick={() => onScanLccPromos()}
                disabled={lccScanning}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${lccScanning ? 'animate-spin' : ''}`} />
                <span>{lccScanning ? '공홈 특가 감지 중...' : 'LCC 공홈 특가 즉시 점검'}</span>
              </button>
            )}
          </div>
        </div>

        {lccMonitorFeeds.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-lg p-6 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
            <span>
              아직 7대 LCC 공홈 특가 모니터 점검 이력이 없습니다. 우측 [LCC 공홈 특가 즉시 점검] 버튼을 눌러 공식 프로모션 페이지와 공지 소식을 지금 확인하세요.
            </span>
            {onScanLccPromos && (
              <button
                type="button"
                onClick={() => onScanLccPromos()}
                disabled={lccScanning}
                className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 whitespace-nowrap"
              >
                지금 7대 LCC 점검하기
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {lccMonitorFeeds.map((feed) => {
              const statusClass =
                feed.status === '공홈 직접 감지'
                  ? 'text-emerald-700 border-emerald-200 bg-emerald-50/50'
                  : feed.status === '공식 공지·기사 연동'
                  ? 'text-blue-700 border-blue-200 bg-blue-50/50'
                  : 'text-slate-600 border-slate-200 bg-slate-50';

              return (
                <div
                  key={feed.airlineCode}
                  className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-slate-900">
                            {feed.airlineNameKo}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500">
                            ({feed.airlineCode}) · {feed.hubAirports.join('/')}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">{feed.note}</p>
                      </div>
                      <span
                        className={`px-2 py-0.5 text-[11px] font-semibold rounded border whitespace-nowrap shrink-0 ${statusClass}`}
                      >
                        {feed.status}
                        {feed.httpStatus ? ` (${feed.httpStatus})` : ''}
                      </span>
                    </div>

                    {feed.detectedTitles.length > 0 ? (
                      <ul className="space-y-1 pt-1 border-t border-slate-100 text-xs text-slate-800">
                        {feed.detectedTitles.slice(0, 2).map((t, idx) => (
                          <li key={idx} className="line-clamp-2 leading-snug">
                            • {t}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="pt-1 border-t border-slate-100 text-xs text-slate-500">
                        자동 텍스트 제목이 추출되지 않았습니다. 아래 공홈 특가 페이지에서 배너를 직접 확인하세요.
                      </p>
                    )}

                    <div className="text-[11px] text-slate-600 flex flex-wrap items-center gap-2">
                      <span>
                        조건: <strong className="text-slate-800">{feed.detectedDiscountText}</strong>
                      </span>
                      {feed.matchedCityCodes.length > 0 && (
                        <span className="font-mono text-slate-500">
                          [{feed.matchedCityCodes.join(', ')}]
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                    {feed.matchedBestOfferId && feed.matchedBestPrice ? (
                      <button
                        type="button"
                        onClick={() => onSelectMatchedOffer(feed.matchedBestOfferId!)}
                        className="font-mono text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap"
                      >
                        매칭 직항 {formatKrw(feed.matchedBestPrice)} ({feed.matchedOffersCount}건)
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-400">
                        현재 탐색 운임 {feed.matchedOffersCount}건
                      </span>
                    )}

                    <a
                      href={feed.promoPageUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
                    >
                      <span>공홈 특가 보기</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* RSS Promo News Collector + Real Fare Cross-Verification Section */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
              <Newspaper className="w-5 h-5 text-blue-700" />
              <span>실시간 항공 특가 기사·행사 자동 수집 및 실운임 교차 검증</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              구글 뉴스 RSS에서 항공사·카드 제휴 행사 기사를 수집해 노선·탑승기간·할인 조건을 추출하고, 실제 Travelpayouts·Google Flights 운임과 교차 검증해 특가만 반영합니다.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {serpapiConfigured && (
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={verifyLiveSeats}
                  onChange={(e) => setVerifyLiveSeats(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700"
                />
                <span>Google Flights 실시간 좌석 추가 검증 (상위 2건)</span>
              </label>
            )}
            <button
              type="button"
              onClick={() => onScanPromos(verifyLiveSeats)}
              disabled={promoScanning}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-700 text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${promoScanning ? 'animate-spin' : ''}`} />
              <span>{promoScanning ? '기사 수집·교차 검증 중...' : '행사 뉴스 수집 & 실좌석 검증'}</span>
            </button>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-3 text-slate-600">
            <span>
              마지막 행사 수집:{' '}
              <strong className="font-mono text-slate-900">
                {lastPromoScanAtKst ?? '아직 실행 안 됨'}
              </strong>
            </span>
            <span className="text-slate-300">|</span>
            <span>
              추출 기사 <strong className="font-mono text-slate-900">{promoNews.length}건</strong>
            </span>
            <span>
              실제 특가 확인{' '}
              <strong className="font-mono text-emerald-700">{verifiedDealCount}건</strong>
            </span>
            <span>
              일반 시세 일치{' '}
              <strong className="font-mono text-slate-700">{regularMatchCount}건</strong>
            </span>
          </div>

          <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50">
            {(
              [
                { id: 'HIDE_EXCLUDED', label: '제외국가 숨김' },
                { id: 'VERIFIED_ONLY', label: '실제 특가 확인만' },
                { id: 'ALL', label: '전체' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setNewsFilter(opt.id)}
                className={`px-2.5 py-1 text-xs rounded-md font-medium ${
                  newsFilter === opt.id
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          {visiblePromoNews.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <p className="text-sm font-medium text-slate-800">
                {promoNews.length === 0
                  ? '수집된 행사 기사 내역이 아직 없습니다.'
                  : '선택한 필터 조건에 해당하는 행사 기사가 없습니다.'}
              </p>
              <p className="text-xs text-slate-500">
                우측 상단 [행사 뉴스 수집 & 실좌석 검증] 버튼을 눌러 최신 항공사 프로모션 기사와 실운임을 대조해 보세요. (자동 스케줄러도 하루 2회 자동 점검합니다.)
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">발행일 · 항공사</th>
                    <th className="py-3 px-3">행사 기사 & 추출 조건</th>
                    <th className="py-3 px-3">추출 탑승 기간</th>
                    <th className="py-3 px-3">실운임 교차 검증 결과</th>
                    <th className="py-3 px-4 text-right">확인 / 원문</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {visiblePromoNews.map((item) => {
                    const statusColor =
                      item.verificationStatus === '실제 특가 확인됨'
                        ? 'text-emerald-700 font-semibold'
                        : item.verificationStatus === '시세 일치(일반)'
                        ? 'text-blue-700 font-medium'
                        : item.verificationStatus === '제외 국가'
                        ? 'text-rose-700 font-medium'
                        : 'text-slate-500';
                    return (
                      <tr key={item.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-semibold text-slate-900">{item.airlineNameKo}</div>
                          <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                            {item.publishedAtKst} · {item.sourceName}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-medium text-slate-900 line-clamp-1">{item.title}</div>
                          <div className="text-slate-500 mt-0.5">
                            조건: <span className="text-slate-700">{item.discountText}</span>
                            {item.matchedCityCodes.length > 0 && (
                              <span className="ml-2 font-mono text-[11px] text-slate-500">
                                [{item.matchedCityCodes.join(', ')}]
                              </span>
                            )}
                            {item.matchedCityCodes.length === 0 && item.matchedCountryCodes.length > 0 && (
                              <span className="ml-2 font-mono text-[11px] text-slate-500">
                                [국가: {item.matchedCountryCodes.join(', ')}]
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                          {item.travelPeriodText}
                        </td>
                        <td className="py-3 px-3">
                          <div className={statusColor}>{item.verificationStatus}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {item.verificationSummary}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            {item.matchedBestOfferId && (
                              <button
                                type="button"
                                onClick={() => onSelectMatchedOffer(item.matchedBestOfferId!)}
                                className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100"
                              >
                                매칭 항공편 ({item.matchedBestPrice ? formatKrw(item.matchedBestPrice) : '보기'})
                              </button>
                            )}
                            <a
                              href={item.articleUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-slate-600 hover:text-blue-700 font-medium"
                            >
                              <span>기사</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* Airline & Card Partner Promotions Section */}
      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">항공사 · 카드사 제휴 프로모션 목록</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            등록하신 보유 카드사와 일치하는 제휴 프로모션은 위 카드 목록에 자동으로 연결 표시됩니다.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">대상 · 구분</th>
                  <th className="py-3 px-3">프로모션 제목 및 혜택</th>
                  <th className="py-3 px-3">유효·탑승 기간</th>
                  <th className="py-3 px-3">운임 반영 여부</th>
                  <th className="py-3 px-4 text-right">링크 · 관리</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {promotions.map((promo) => {
                  const airline = airlineMap.get(promo.airlineCode);
                  const linkedOwnedCards = cards.filter((c) => {
                    const issuers = promo.applicableCardIssuers ?? [];
                    return (
                      c.isActive &&
                      (issuers.includes(c.issuer) ||
                        (promo.category === '카드사 제휴' &&
                          (promo.title.includes(c.issuer) || promo.notes.includes(c.issuer))))
                    );
                  });

                  return (
                    <tr key={promo.id} className="hover:bg-slate-50">
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="font-semibold text-slate-900">
                          {promo.airlineCode === 'ALL'
                            ? promo.applicableCardIssuers?.join(', ') || '전 항공사'
                            : promo.airlineCode.includes(',')
                            ? `${promo.applicableCardIssuers?.join(', ') ?? '지정 항공사'}`
                            : airline?.nameKo ?? promo.airlineCode}
                        </div>
                        <div className="text-slate-500">
                          {promo.category} · {promo.applicableChannel}
                        </div>
                        {linkedOwnedCards.length > 0 && (
                          <div className="text-[10px] font-semibold text-blue-700 mt-0.5">
                            보유 카드 연관: {linkedOwnedCards.map((c) => c.productName).join(', ')}
                          </div>
                        )}
                        {promo.sourceType === 'rss_auto' && (
                          <div className="text-[10px] font-medium text-amber-700 mt-0.5">
                            기사 자동 추출
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-3">
                        <div className="font-medium text-slate-900">{promo.title}</div>
                        <div className="text-slate-500 mt-0.5">
                          {promo.discountText} · {promo.notes}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 font-mono text-slate-600 whitespace-nowrap">
                        <div>
                          예약: {promo.validFrom} ~ {promo.validUntil}
                        </div>
                        <div className="text-slate-400">탑승: {promo.travelPeriod}</div>
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onTogglePromoVerified(promo.id, !promo.isVerifiedOnFare)}
                          className={`inline-flex items-center gap-1 font-medium px-2 py-1 rounded border ${
                            promo.isVerifiedOnFare
                              ? 'text-emerald-700 border-emerald-200 bg-emerald-50 hover:bg-emerald-100'
                              : 'text-amber-700 border-amber-200 bg-amber-50 hover:bg-amber-100'
                          }`}
                          title="클릭하여 실결제가 적용 여부를 전환"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          <span>{promo.isVerifiedOnFare ? '운임 적용 확인됨' : '미확인 (참고용)'}</span>
                        </button>
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2.5">
                          <a
                            href={promo.officialUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-blue-700 hover:underline font-medium"
                          >
                            <span>{promo.sourceType === 'rss_auto' ? '기사 원문' : '공식 페이지'}</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                          <button
                            type="button"
                            onClick={() => onDeletePromo(promo.id)}
                            className="p-1 text-slate-400 hover:text-rose-600 rounded"
                            aria-label="프로모션 삭제"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
