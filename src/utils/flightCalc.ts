import {
  CardFlightAssociation,
  Airline,
  City,
  Country,
  CreditCard,
  CustomRadarRule,
  DealGrade,
  EnrichedFlightOffer,
  FlightOffer,
  FlightPricePoint,
  Promotion,
  RealPayBreakdown,
} from '../types/flight';

export function formatKrw(amount: number): string {
  return `${Math.round(amount).toLocaleString('ko-KR')}원`;
}

export function formatDurationKo(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h}시간` : `${h}시간 ${m}분`;
}

export interface FlightScheduleInput {
  tripType?: 'roundtrip' | 'oneway';
  departureDate: string;
  departureTime?: string;
  arrivalDate?: string;
  arrivalTime?: string;
  returnDate?: string;
  returnDepartureDate?: string;
  returnDepartureTime?: string;
  returnArrivalDate?: string;
  returnArrivalTime?: string;
}

export interface FlightScheduleDisplay {
  isRoundtrip: boolean;
  hasReturnTimes: boolean;
  tripDays: number | null;
  outboundDate: string;
  outboundTimeRange: string;
  outboundSummary: string;
  returnDepartureDate?: string;
  returnArrivalDate?: string;
  returnTimeRange: string | null;
  returnSummary: string | null;
  returnInlineLabel: string;
}

export function hasCompleteFlightSchedule(offer: {
  tripType: 'roundtrip' | 'oneway';
  departureTime?: string;
  arrivalTime?: string;
  returnDepartureTime?: string;
  returnArrivalTime?: string;
}): boolean {
  if (!offer.departureTime || !offer.arrivalTime) return false;
  if (offer.tripType === 'roundtrip') {
    return Boolean(offer.returnDepartureTime && offer.returnArrivalTime);
  }
  return true;
}

export function getFlightScheduleDisplay(input: FlightScheduleInput): FlightScheduleDisplay {
  const retDepDate = input.returnDepartureDate;
  const retArrDate = input.returnArrivalDate ?? input.returnDate;
  const isRoundtrip =
    input.tripType === 'roundtrip' ||
    (input.tripType !== 'oneway' && Boolean(retArrDate || retDepDate));

  const outboundShift =
    input.arrivalDate && input.departureDate
      ? diffDaysKst(input.departureDate, input.arrivalDate)
      : 0;
  const outboundShiftTag =
    outboundShift > 0 ? `(+${outboundShift}일)` : outboundShift < 0 ? `(${outboundShift}일)` : '';

  const outboundTimeRange =
    input.departureTime && input.arrivalTime
      ? `${input.departureTime}→${input.arrivalTime}${outboundShiftTag ? ` ${outboundShiftTag}` : ''}`
      : input.departureTime
        ? `${input.departureTime} 출발`
        : '시간 미확인';
  const outboundSummary = `${input.departureDate} ${outboundTimeRange}`;

  if (!isRoundtrip) {
    return {
      isRoundtrip: false,
      hasReturnTimes: false,
      tripDays: null,
      outboundDate: input.departureDate,
      outboundTimeRange,
      outboundSummary,
      returnTimeRange: null,
      returnSummary: null,
      returnInlineLabel: '편도 직항',
    };
  }

  const tripDays = getTripDurationDays({
    tripType: 'roundtrip',
    departureDate: input.departureDate,
    returnDate: input.returnDate,
    returnArrivalDate: input.returnArrivalDate,
  });

  const hasReturnTimes = Boolean(input.returnDepartureTime && input.returnArrivalTime);
  const effectiveRetDepDate = retDepDate ?? retArrDate;
  const effectiveRetArrDate = retArrDate ?? retDepDate;
  const retShift =
    effectiveRetDepDate && effectiveRetArrDate
      ? diffDaysKst(effectiveRetDepDate, effectiveRetArrDate)
      : 0;
  const retShiftTag =
    retShift > 0 ? `(+${retShift}일)` : retShift < 0 ? `(${retShift}일)` : '';

  let returnTimeRange: string;
  if (input.returnDepartureTime && input.returnArrivalTime) {
    returnTimeRange = `${input.returnDepartureTime}→${input.returnArrivalTime}${
      retShiftTag ? ` ${retShiftTag}` : ''
    }`;
  } else if (input.returnDepartureTime) {
    returnTimeRange = `${input.returnDepartureTime} 출발`;
  } else {
    returnTimeRange = '시간 미확인';
  }

  const returnDateDisplay = effectiveRetDepDate ?? effectiveRetArrDate ?? '';
  const daysTag = tripDays !== null ? ` (${tripDays}일)` : '';
  const returnSummary = returnDateDisplay
    ? `${returnDateDisplay} ${returnTimeRange}${daysTag}`
    : `${returnTimeRange}${daysTag}`;

  const returnInlineLabel = returnDateDisplay
    ? `귀국 ${returnSummary}`
    : `귀국 ${returnTimeRange}`;

  return {
    isRoundtrip: true,
    hasReturnTimes,
    tripDays,
    outboundDate: input.departureDate,
    outboundTimeRange,
    outboundSummary,
    returnDepartureDate: effectiveRetDepDate,
    returnArrivalDate: effectiveRetArrDate,
    returnTimeRange,
    returnSummary,
    returnInlineLabel,
  };
}

export function getTodayKstDateString(now: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(now);
}

export function getNowKstString(now: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return `${formatter.format(now)} KST`;
}

export function addDaysKst(baseDateStr: string, days: number): string {
  const [y, m, d] = baseDateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function diffDaysKst(fromDateStr: string, toDateStr: string): number {
  const [y1, m1, d1] = fromDateStr.split('-').map(Number);
  const [y2, m2, d2] = toDateStr.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / (1000 * 60 * 60 * 24));
}

const AIRPORT_TIMEZONE_OVERRIDES: Record<string, string> = {
  DPS: 'Asia/Makassar',
  CGK: 'Asia/Jakarta',
  GUM: 'Pacific/Guam',
  SPN: 'Pacific/Saipan',
  HNL: 'Pacific/Honolulu',
};

const COUNTRY_TIMEZONE_MAP: Record<string, string> = {
  KR: 'Asia/Seoul',
  JP: 'Asia/Tokyo',
  TW: 'Asia/Taipei',
  CN: 'Asia/Shanghai',
  HK: 'Asia/Hong_Kong',
  MO: 'Asia/Macau',
  PH: 'Asia/Manila',
  MY: 'Asia/Kuala_Lumpur',
  SG: 'Asia/Singapore',
  VN: 'Asia/Ho_Chi_Minh',
  TH: 'Asia/Bangkok',
  ID: 'Asia/Jakarta',
  KH: 'Asia/Phnom_Penh',
  LA: 'Asia/Vientiane',
  MN: 'Asia/Ulaanbaatar',
};

export function getAirportTimeZone(countryCode?: string, airportCode?: string): string {
  const ap = (airportCode ?? '').trim().toUpperCase();
  if (ap && AIRPORT_TIMEZONE_OVERRIDES[ap]) {
    return AIRPORT_TIMEZONE_OVERRIDES[ap];
  }
  const cc = (countryCode ?? '').trim().toUpperCase();
  if (cc && COUNTRY_TIMEZONE_MAP[cc]) {
    return COUNTRY_TIMEZONE_MAP[cc];
  }
  return 'Asia/Seoul';
}

export function formatDateTimeInTimeZone(
  date: Date,
  timeZone: string
): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  const hh = get('hour') === '24' ? '00' : get('hour');
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    time: `${hh}:${get('minute')}`,
  };
}

/**
 * Computes inclusive trip length in days based on Korean departure date
 * and Korean return arrival date (e.g., 20th departure -> 24th arrival = 5 days).
 */
export function getTripDurationDays(offer: {
  tripType: 'roundtrip' | 'oneway';
  departureDate: string;
  returnDate?: string;
  returnArrivalDate?: string;
}): number | null {
  if (offer.tripType !== 'roundtrip') return null;
  const arrivalInKr = offer.returnArrivalDate ?? offer.returnDate;
  if (!arrivalInKr || !offer.departureDate) return null;
  return Math.max(1, diffDaysKst(offer.departureDate, arrivalInKr) + 1);
}

export type StayDurationGroupKey = 'short' | 'medium' | 'long' | 'oneway';

export function getStayDurationGroup(offer: {
  tripType: 'roundtrip' | 'oneway';
  departureDate: string;
  returnDate?: string;
  returnArrivalDate?: string;
}): { key: StayDurationGroupKey; label: string } {
  if (offer.tripType === 'oneway') {
    return { key: 'oneway', label: '편도' };
  }
  const days = getTripDurationDays(offer);
  if (days === null || days <= 5) {
    return { key: 'short', label: '단기(2~5일)' };
  }
  if (days <= 10) {
    return { key: 'medium', label: '중기(6~10일)' };
  }
  return { key: 'long', label: '장기(11일+)' };
}

export function getSeasonInfo(departureDate: string): {
  group: 'peak' | 'regular';
  label: string;
} {
  const mmdd = departureDate.slice(5, 10);
  // Year-end / New Year peak (Dec 20 ~ Jan 5)
  if (mmdd >= '12-20' || mmdd <= '01-05') {
    return { group: 'peak', label: '연말·연초 성수기' };
  }
  // Lunar New Year 2027 peak window (Feb 5 ~ Feb 10) & 2026/2027 summer peak (Jul 20 ~ Aug 20)
  if (
    (departureDate >= '2027-02-05' && departureDate <= '2027-02-10') ||
    (mmdd >= '07-20' && mmdd <= '08-20')
  ) {
    return {
      group: 'peak',
      label: departureDate.startsWith('2027-02') ? '설 연휴 성수기' : '여름 성수기',
    };
  }
  return { group: 'regular', label: '비수기·일반' };
}

export function getWeekdayIndexKst(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

const WEEKDAY_NAMES_KO = ['일', '월', '화', '수', '목', '금', '토'];

export function getWeekdayNameKo(dayIdx: number): string {
  return WEEKDAY_NAMES_KO[dayIdx] ?? '';
}

// Official South Korean public holidays & substitute holidays (2026-12 ~ 2028-12)
export const KOREAN_HOLIDAYS: Record<string, string> = {
  '2026-12-25': '성탄절',
  '2027-01-01': '신정',
  '2027-02-06': '설날 연휴',
  '2027-02-07': '설날',
  '2027-02-08': '설날 연휴',
  '2027-02-09': '설날 대체공휴일',
  '2027-03-01': '삼일절',
  '2027-05-05': '어린이날',
  '2027-05-13': '부처님오신날',
  '2027-06-06': '현충일',
  '2027-08-15': '광복절',
  '2027-08-16': '광복절 대체공휴일',
  '2027-09-14': '추석 연휴',
  '2027-09-15': '추석',
  '2027-09-16': '추석 연휴',
  '2027-10-03': '개천절',
  '2027-10-04': '개천절 대체공휴일',
  '2027-10-09': '한글날',
  '2027-10-11': '한글날 대체공휴일',
  '2027-12-25': '성탄절',
  '2027-12-27': '성탄절 대체공휴일',
  '2028-01-01': '신정',
  '2028-01-26': '설날 연휴',
  '2028-01-27': '설날',
  '2028-01-28': '설날 연휴',
  '2028-03-01': '삼일절',
  '2028-05-02': '부처님오신날',
  '2028-05-05': '어린이날',
  '2028-06-06': '현충일',
  '2028-08-15': '광복절',
  '2028-10-02': '추석 연휴',
  '2028-10-03': '추석·개천절',
  '2028-10-04': '추석 연휴',
  '2028-10-05': '추석 대체공휴일',
  '2028-10-09': '한글날',
  '2028-12-25': '성탄절',
};

export function getKoreanHolidayName(dateStr: string): string | null {
  return KOREAN_HOLIDAYS[dateStr] ?? null;
}

export function computeTripLeaveStats(
  departureDate: string,
  returnEndDate?: string
): {
  requiredAnnualLeaveDays: number;
  holidayNamesInTrip: string[];
} {
  if (!departureDate) {
    return { requiredAnnualLeaveDays: 0, holidayNamesInTrip: [] };
  }
  const endDate = returnEndDate && returnEndDate >= departureDate ? returnEndDate : departureDate;
  const spanDays = Math.min(45, Math.max(0, diffDaysKst(departureDate, endDate)));
  let leaveDays = 0;
  const holidaySet = new Set<string>();

  for (let i = 0; i <= spanDays; i++) {
    const d = addDaysKst(departureDate, i);
    const dow = getWeekdayIndexKst(d);
    const holiday = getKoreanHolidayName(d);
    if (holiday) holidaySet.add(holiday);
    const isWeekend = dow === 0 || dow === 6;
    if (!isWeekend && !holiday) {
      leaveDays += 1;
    }
  }

  return {
    requiredAnnualLeaveDays: leaveDays,
    holidayNamesInTrip: Array.from(holidaySet),
  };
}

function parseMinutesOfDay(hhmm?: string): number | null {
  if (!hhmm || !/^\d{1,2}:\d{2}/.test(hhmm)) return null;
  const [h, m] = hhmm.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
}

export function evaluateFlightSchedule(flight: {
  tripType: 'roundtrip' | 'oneway';
  departureTime: string;
  returnDepartureTime?: string;
  returnArrivalTime?: string;
}): {
  scheduleTier: 'prime' | 'after_work' | 'regular' | 'off_peak';
  scheduleLabel: string;
  scheduleScore: number;
  isAfterWorkDeparture: boolean;
} {
  const depMin = parseMinutesOfDay(flight.departureTime) ?? 9 * 60;
  const isAfterWorkDeparture = depMin >= 18 * 60 && depMin <= 23 * 60 + 59;
  const isMorningOut = depMin >= 6 * 60 && depMin <= 12 * 60 + 30;
  const isEarlyDawnOut = depMin < 6 * 60;

  if (flight.tripType === 'oneway') {
    if (isMorningOut) {
      return {
        scheduleTier: 'prime',
        scheduleLabel: '오전 알짜',
        scheduleScore: 90,
        isAfterWorkDeparture,
      };
    }
    if (isAfterWorkDeparture) {
      return {
        scheduleTier: 'after_work',
        scheduleLabel: '퇴근 후 출발',
        scheduleScore: 76,
        isAfterWorkDeparture,
      };
    }
    if (isEarlyDawnOut) {
      return {
        scheduleTier: 'off_peak',
        scheduleLabel: '새벽 출발',
        scheduleScore: 45,
        isAfterWorkDeparture,
      };
    }
    return {
      scheduleTier: 'regular',
      scheduleLabel: '일반 시간대',
      scheduleScore: 68,
      isAfterWorkDeparture,
    };
  }

  const retDepMin =
    parseMinutesOfDay(flight.returnDepartureTime) ??
    parseMinutesOfDay(flight.returnArrivalTime);
  const isAfternoonReturn = retDepMin !== null ? retDepMin >= 13 * 60 + 30 : true;
  const isVeryEarlyReturn = retDepMin !== null && retDepMin < 10 * 60;

  if (isMorningOut && isAfternoonReturn) {
    return {
      scheduleTier: 'prime',
      scheduleLabel: '알짜 일정',
      scheduleScore: 95,
      isAfterWorkDeparture,
    };
  }
  if (isAfterWorkDeparture && isAfternoonReturn) {
    return {
      scheduleTier: 'after_work',
      scheduleLabel: '퇴근 후 출발',
      scheduleScore: 84,
      isAfterWorkDeparture,
    };
  }
  if (isVeryEarlyReturn || (depMin >= 15 * 60 && !isAfterWorkDeparture && !isAfternoonReturn)) {
    return {
      scheduleTier: 'off_peak',
      scheduleLabel: isVeryEarlyReturn ? '아침 귀국' : '비선호 시간대',
      scheduleScore: 42,
      isAfterWorkDeparture,
    };
  }
  if (isAfterWorkDeparture) {
    return {
      scheduleTier: 'after_work',
      scheduleLabel: '퇴근 후 출발',
      scheduleScore: 74,
      isAfterWorkDeparture,
    };
  }
  return {
    scheduleTier: 'regular',
    scheduleLabel: '일반 시간대',
    scheduleScore: 68,
    isAfterWorkDeparture,
  };
}

export function computeDealGrade(
  currentPrice: number,
  baselineAvgPrice: number,
  sampleCount: number,
  minSamples: number = 7
): { discountRate: number; dealGrade: DealGrade } {
  if (sampleCount < minSamples || baselineAvgPrice <= 0) {
    return { discountRate: 0, dealGrade: '데이터 부족' };
  }
  const rawRate = ((baselineAvgPrice - currentPrice) / baselineAvgPrice) * 100;
  const discountRate = Math.round(rawRate * 10) / 10;

  if (discountRate >= 40) return { discountRate, dealGrade: 'S급' };
  if (discountRate >= 30) return { discountRate, dealGrade: 'A급' };
  if (discountRate >= 20) return { discountRate, dealGrade: 'B급' };
  if (discountRate >= 10) return { discountRate, dealGrade: 'C급' };
  return { discountRate, dealGrade: '일반' };
}

export function getCardMatchedPromotions(card: CreditCard, promotions: Promotion[]): Promotion[] {
  const issuerPrefix = card.issuer.replace(/카드$/, '').trim();
  return promotions.filter((p) => {
    if (p.applicableCardIssuers?.some((ci) => ci === card.issuer)) return true;
    if (p.category === '카드사 제휴') {
      const hay = `${p.title} ${p.notes}`;
      if (hay.includes(card.issuer) || (issuerPrefix.length >= 2 && hay.includes(issuerPrefix))) {
        return true;
      }
      if (hay.includes(card.productName)) return true;
    }
    return false;
  });
}

function promoMatchesFlight(promo: Promotion, flight: FlightOffer): boolean {
  const airlineTokens = promo.airlineCode
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);
  const airlineOk =
    airlineTokens.includes('ALL') || airlineTokens.includes(flight.airlineCode.toUpperCase());
  if (!airlineOk) return false;
  return (
    promo.applicableRoutes.includes('ALL') ||
    promo.applicableRoutes.includes(flight.arrivalCityCode)
  );
}

export function calculateRealPayBreakdown(
  flight: FlightOffer,
  requireCheckedBaggage: boolean,
  creditCards: CreditCard[],
  promotions: Promotion[],
  selectedCardId?: string | null
): RealPayBreakdown {
  const baggageAddedFee =
    requireCheckedBaggage && !flight.checkedBaggageIncluded ? flight.checkedBaggageFee : 0;

  const subtotalBeforeDiscounts = flight.listedPrice + baggageAddedFee;

  // Verified airline coupon matching airline & city (excluding card-partner promos evaluated per owned card)
  const matchingCoupon = promotions.find((p) => {
    if (!p.isVerifiedOnFare || p.couponAmountKrw <= 0) return false;
    if (p.category === '카드사 제휴' && (p.applicableCardIssuers?.length ?? 0) > 0) return false;
    return promoMatchesFlight(p, flight);
  });
  const couponDiscount = matchingCoupon ? matchingCoupon.couponAmountKrw : 0;

  const priceAfterCoupon = Math.max(0, subtotalBeforeDiscounts - couponDiscount);

  // Evaluate owned active cards & associated partner promotions
  const activeOwnedCards = creditCards.filter((c) => c.isActive);
  const candidateCards = selectedCardId
    ? activeOwnedCards.filter((c) => c.id === selectedCardId)
    : activeOwnedCards;

  let bestVerifiedDiscount = 0;
  let bestUnverifiedDiscount = 0;
  let bestCardName: string | null = null;
  let warningMessage: string | null = null;
  const associatedCards: CardFlightAssociation[] = [];

  for (const card of activeOwnedCards) {
    const matchedPromos = getCardMatchedPromotions(card, promotions).filter((p) =>
      promoMatchesFlight(p, flight)
    );
    const hasCardRule =
      card.discountRatePercent > 0 &&
      (card.applicableAirlines.includes('ALL') ||
        card.applicableAirlines.includes(flight.airlineCode));
    if (!hasCardRule && matchedPromos.length === 0) continue;

    const topPromo = matchedPromos[0];
    const promoAmount = topPromo?.couponAmountKrw ?? 0;
    const rateDiscount =
      hasCardRule && priceAfterCoupon >= card.minSpendKrw
        ? Math.min(
            Math.round((priceAfterCoupon * card.discountRatePercent) / 100),
            card.discountCapKrw > 0 ? card.discountCapKrw : 50000
          )
        : 0;
    const rawDiscount = Math.max(rateDiscount, promoAmount);
    const benefitSummary = hasCardRule
      ? `${card.discountRatePercent}% ${card.discountMethod}${card.discountCapKrw > 0 ? ` (최대 ${formatKrw(card.discountCapKrw)})` : ''}`
      : topPromo?.discountText ?? '카드사 제휴 혜택';
    const isEligibleChecked =
      card.prevMonthReqMet && (card.isVerified || Boolean(topPromo?.isVerifiedOnFare));

    associatedCards.push({
      cardId: card.id,
      issuer: card.issuer,
      productName: card.productName,
      benefitSummary,
      estimatedDiscountKrw: rawDiscount,
      isEligibleChecked,
      sourceLabel: topPromo ? topPromo.title : `${card.issuer} 등록 혜택`,
    });
  }

  for (const card of candidateCards) {
    const matchedPromos = getCardMatchedPromotions(card, promotions).filter((p) =>
      promoMatchesFlight(p, flight)
    );
    const hasCardRule =
      card.discountRatePercent > 0 &&
      (card.applicableAirlines.includes('ALL') ||
        card.applicableAirlines.includes(flight.airlineCode));
    const topPromo = matchedPromos[0];

    if (!hasCardRule && !topPromo) {
      if (selectedCardId) {
        warningMessage = `${card.issuer} (${card.productName}): 현재 노선/항공사에 연관된 할인 혜택이 없습니다.`;
      }
      continue;
    }

    const spendEligible = !hasCardRule || priceAfterCoupon >= card.minSpendKrw || Boolean(topPromo);
    if (!spendEligible) {
      if (selectedCardId) {
        warningMessage = `${card.issuer} 최소 결제 금액(${formatKrw(card.minSpendKrw)}) 미달`;
      }
      continue;
    }

    const rateDiscount =
      hasCardRule && priceAfterCoupon >= card.minSpendKrw
        ? Math.min(
            Math.round((priceAfterCoupon * card.discountRatePercent) / 100),
            card.discountCapKrw > 0 ? card.discountCapKrw : 50000
          )
        : 0;
    const rawDiscount = Math.max(rateDiscount, topPromo?.couponAmountKrw ?? 0);
    const isEligibleChecked =
      card.prevMonthReqMet && (card.isVerified || Boolean(topPromo?.isVerifiedOnFare));

    if (isEligibleChecked && rawDiscount > 0) {
      if (rawDiscount > bestVerifiedDiscount) {
        bestVerifiedDiscount = rawDiscount;
        bestCardName = `${card.issuer} ${card.productName}`;
        warningMessage = null;
      }
    } else if (rawDiscount > 0) {
      if (rawDiscount > bestUnverifiedDiscount) {
        bestUnverifiedDiscount = rawDiscount;
        if (!bestCardName) {
          bestCardName = `${card.issuer} ${card.productName}`;
        }
        warningMessage = !card.prevMonthReqMet
          ? `${card.issuer} 혜택 연관 · '할인 가능 여부' 미체크로 실결제가 반영 보류`
          : `${card.issuer} 혜택 연관 · 공식 적용 확인 전 (예상 할인 참고)`;
      }
    }
  }

  // Only verified discounts satisfying all conditions reduce estimatedFinalPrice (Section 9-1 & 14-7)
  const estimatedFinalPrice = Math.max(0, priceAfterCoupon - bestVerifiedDiscount);

  return {
    listedPrice: flight.listedPrice,
    baggageAddedFee,
    couponDiscount,
    verifiedCardDiscount: bestVerifiedDiscount,
    unverifiedEstimatedDiscount: bestVerifiedDiscount === 0 ? bestUnverifiedDiscount : 0,
    appliedCardName: bestCardName,
    appliedCouponTitle: matchingCoupon ? matchingCoupon.title : null,
    estimatedFinalPrice,
    cardConditionWarning: warningMessage,
    associatedCards,
  };
}

export function enrichFlights(
  flights: FlightOffer[],
  cities: City[],
  countries: Country[],
  airlines: Airline[],
  creditCards: CreditCard[],
  promotions: Promotion[],
  requireCheckedBaggage: boolean,
  selectedCardId?: string | null,
  todayKst: string = getTodayKstDateString()
): EnrichedFlightOffer[] {
  const cityMap = new Map(cities.map((c) => [c.code, c]));
  const countryMap = new Map(countries.map((c) => [c.code, c]));
  const airlineMap = new Map(airlines.map((a) => [a.code, a]));

  // Build peer price buckets across available direct offers for realistic season/stay comparison
  const seasonStayBuckets = new Map<string, number[]>();
  const stayBuckets = new Map<string, number[]>();
  const seasonBuckets = new Map<string, number[]>();
  const routeBuckets = new Map<string, number[]>();

  const pushBucket = (map: Map<string, number[]>, key: string, price: number) => {
    const arr = map.get(key);
    if (arr) arr.push(price);
    else map.set(key, [price]);
  };

  for (const fl of flights) {
    if (!fl.isDirect || fl.availabilityStatus === '가격 확인 불가' || fl.listedPrice <= 0) continue;
    const rKey = `${fl.departureAirport}-${fl.arrivalCityCode}-${fl.tripType}`;
    const stay = getStayDurationGroup(fl);
    const season = getSeasonInfo(fl.departureDate);
    pushBucket(seasonStayBuckets, `${rKey}|${season.group}|${stay.key}`, fl.listedPrice);
    pushBucket(stayBuckets, `${rKey}|${stay.key}`, fl.listedPrice);
    pushBucket(seasonBuckets, `${rKey}|${season.group}`, fl.listedPrice);
    pushBucket(routeBuckets, rKey, fl.listedPrice);
  }

  const avgOf = (arr?: number[]) =>
    arr && arr.length > 0 ? Math.round(arr.reduce((s, v) => s + v, 0) / arr.length) : 0;

  return flights.map((flight) => {
    const city = cityMap.get(flight.arrivalCityCode);
    const country = countryMap.get(flight.countryCode);
    const airline = airlineMap.get(flight.airlineCode);

    const rKey = `${flight.departureAirport}-${flight.arrivalCityCode}-${flight.tripType}`;
    const stay = getStayDurationGroup(flight);
    const season = getSeasonInfo(flight.departureDate);

    const ssPrices = seasonStayBuckets.get(`${rKey}|${season.group}|${stay.key}`) ?? [];
    const stPrices = stayBuckets.get(`${rKey}|${stay.key}`) ?? [];
    const sePrices = seasonBuckets.get(`${rKey}|${season.group}`) ?? [];
    const rtPrices = routeBuckets.get(rKey) ?? [];

    const historicalBaseline =
      flight.sampleCount >= 7 && flight.baselineAvgPrice > 0 ? flight.baselineAvgPrice : 0;

    let effectiveBaselinePrice = flight.baselineAvgPrice;
    let effectiveSamples = flight.sampleCount;
    let minSampleThreshold = 7;
    let baselineTier: EnrichedFlightOffer['baselineTier'] = 'route_fallback';
    let baselineSourceLabel = '';
    const seasonTag = season.group === 'peak' ? '성수기' : '비수기';

    const applyHistoricalSanityCap = (
      bucketAvg: number,
      bucketSamples: number,
      baseLabel: string
    ): { price: number; label: string } => {
      if (historicalBaseline <= 0) {
        return { price: bucketAvg, label: baseLabel };
      }
      // In regular (off-peak) season, sparse cached outliers must not inflate baseline far above route history
      if (season.group === 'regular' && bucketAvg > historicalBaseline * 1.12) {
        const capped = Math.round(historicalBaseline * 1.12);
        return {
          price: capped,
          label: `${baseLabel} · 노선 누적기준 상한 보정`,
        };
      }
      // In peak season with small cache sample (<6), avoid extreme distortion from 2-3 outlier fares
      if (season.group === 'peak' && bucketSamples < 6 && bucketAvg > historicalBaseline * 1.25) {
        const capped = Math.round(historicalBaseline * 1.2);
        return {
          price: capped,
          label: `${baseLabel} · 성수기 상한 보정`,
        };
      }
      return { price: bucketAvg, label: baseLabel };
    };

    if (ssPrices.length >= 3) {
      const res = applyHistoricalSanityCap(
        avgOf(ssPrices),
        ssPrices.length,
        `${seasonTag}·${stay.label} (${ssPrices.length}건 평균)`
      );
      effectiveBaselinePrice = res.price;
      effectiveSamples = ssPrices.length;
      minSampleThreshold = 3;
      baselineTier = 'season_stay';
      baselineSourceLabel = res.label;
    } else if (stPrices.length >= 3) {
      const res = applyHistoricalSanityCap(
        avgOf(stPrices),
        stPrices.length,
        `동일노선·${stay.label} (${stPrices.length}건 평균)`
      );
      effectiveBaselinePrice = res.price;
      effectiveSamples = stPrices.length;
      minSampleThreshold = 3;
      baselineTier = 'stay';
      baselineSourceLabel = res.label;
    } else if (sePrices.length >= 3) {
      const res = applyHistoricalSanityCap(
        avgOf(sePrices),
        sePrices.length,
        `동일노선·${seasonTag} (${sePrices.length}건 평균)`
      );
      effectiveBaselinePrice = res.price;
      effectiveSamples = sePrices.length;
      minSampleThreshold = 3;
      baselineTier = 'season';
      baselineSourceLabel = res.label;
    } else if (rtPrices.length >= 3) {
      const res = applyHistoricalSanityCap(
        avgOf(rtPrices),
        rtPrices.length,
        `동일노선 전체 평균 (${rtPrices.length}건 Fallback)`
      );
      effectiveBaselinePrice = res.price;
      effectiveSamples = rtPrices.length;
      minSampleThreshold = 3;
      baselineTier = 'route_fallback';
      baselineSourceLabel = res.label;
    } else if (flight.sampleCount >= 7 && flight.baselineAvgPrice > 0) {
      effectiveBaselinePrice = flight.baselineAvgPrice;
      effectiveSamples = flight.sampleCount;
      minSampleThreshold = 7;
      baselineTier = 'route_fallback';
      baselineSourceLabel = `노선 누적 기준가 (${flight.sampleCount}건 Fallback)`;
    } else {
      effectiveBaselinePrice = flight.baselineAvgPrice > 0 ? flight.baselineAvgPrice : flight.listedPrice;
      effectiveSamples = Math.max(rtPrices.length, flight.sampleCount);
      minSampleThreshold = 3;
      baselineTier = 'insufficient';
      baselineSourceLabel = `노선/기간 표본 부족 (${effectiveSamples}건)`;
    }

    const { discountRate, dealGrade } = computeDealGrade(
      flight.listedPrice,
      effectiveBaselinePrice,
      effectiveSamples,
      minSampleThreshold
    );
    const recentDropAmount = Math.max(0, flight.previousPrice - flight.listedPrice);
    const recentDropRate =
      flight.previousPrice > 0
        ? Math.round(((flight.previousPrice - flight.listedPrice) / flight.previousPrice) * 1000) /
          10
        : 0;
    const daysUntilDeparture = diffDaysKst(todayKst, flight.departureDate);
    const realPay = calculateRealPayBreakdown(
      flight,
      requireCheckedBaggage,
      creditCards,
      promotions,
      selectedCardId
    );
    const { discountRate: realPayDiscountRate, dealGrade: realPayDealGrade } = computeDealGrade(
      realPay.estimatedFinalPrice,
      effectiveBaselinePrice,
      effectiveSamples,
      minSampleThreshold
    );
    const leaveStats = computeTripLeaveStats(
      flight.departureDate,
      flight.tripType === 'roundtrip' ? (flight.returnArrivalDate ?? flight.returnDate) : undefined
    );
    const scheduleEval = evaluateFlightSchedule(flight);

    return {
      ...flight,
      baselineAvgPrice: historicalBaseline > 0 ? historicalBaseline : effectiveBaselinePrice,
      cityNameKo: city?.nameKo ?? flight.arrivalCityCode,
      countryNameKo: country?.nameKo ?? flight.countryCode,
      airlineNameKo: airline?.nameKo ?? flight.airlineCode,
      airlineType: airline?.type ?? 'LCC',
      discountRate,
      recentDropRate,
      recentDropAmount,
      dealGrade,
      effectiveBaselinePrice,
      historicalBaselinePrice: historicalBaseline > 0 ? historicalBaseline : effectiveBaselinePrice,
      baselineSourceLabel,
      baselineTier,
      seasonLabel: season.label,
      stayGroupLabel: stay.label,
      realPayDiscountRate,
      realPayDealGrade,
      daysUntilDeparture,
      scheduleTier: scheduleEval.scheduleTier,
      scheduleLabel: scheduleEval.scheduleLabel,
      scheduleScore: scheduleEval.scheduleScore,
      requiredAnnualLeaveDays: leaveStats.requiredAnnualLeaveDays,
      holidayNamesInTrip: leaveStats.holidayNamesInTrip,
      isAfterWorkDeparture: scheduleEval.isAfterWorkDeparture,
      realPay,
    };
  });
}

export interface WeekdayComboSummary {
  comboKey: string; // e.g. '3-6'
  depDayIdx: number;
  retDayIdx: number;
  depDayLabel: string;
  retDayLabel: string;
  comboLabel: string; // e.g. '수 출발 → 토 귀국'
  shortLabel: string; // e.g. '수→토'
  minListedPrice: number;
  minRealPayPrice: number;
  avgPrice: number;
  count: number;
  isMidweekSweetSpot: boolean;
  isCheapestOverall: boolean;
  bestOffer: EnrichedFlightOffer;
}

export function buildWeekdayComboSummaries(
  offers: EnrichedFlightOffer[]
): WeekdayComboSummary[] {
  const buckets = new Map<string, EnrichedFlightOffer[]>();
  for (const o of offers) {
    if (o.tripType !== 'roundtrip' || !o.isDirect || o.availabilityStatus === '가격 확인 불가') {
      continue;
    }
    const tripDays = getTripDurationDays(o);
    if (tripDays === null || tripDays < 2 || tripDays > 5) continue;
    const retArrDate = o.returnArrivalDate ?? o.returnDate;
    if (!retArrDate) continue;
    const depIdx = getWeekdayIndexKst(o.departureDate);
    const retIdx = getWeekdayIndexKst(retArrDate);
    const key = `${depIdx}-${retIdx}`;
    const arr = buckets.get(key);
    if (arr) arr.push(o);
    else buckets.set(key, [o]);
  }

  const summaries: WeekdayComboSummary[] = [];
  for (const [comboKey, list] of buckets.entries()) {
    const sorted = [...list].sort((a, b) => a.listedPrice - b.listedPrice);
    const best = sorted[0];
    const [depStr, retStr] = comboKey.split('-');
    const depDayIdx = Number(depStr);
    const retDayIdx = Number(retStr);
    const depDayLabel = getWeekdayNameKo(depDayIdx);
    const retDayLabel = getWeekdayNameKo(retDayIdx);
    const minRealPayPrice = Math.min(...list.map((o) => o.realPay.estimatedFinalPrice));
    const avgPrice = Math.round(list.reduce((s, o) => s + o.listedPrice, 0) / list.length);
    // Midweek departure (Tue=2, Wed=3, Thu=4) with Fri/Sat/Sun/Mon return (5, 6, 0, 1)
    const isMidweekSweetSpot =
      [2, 3, 4].includes(depDayIdx) && [5, 6, 0, 1].includes(retDayIdx);

    summaries.push({
      comboKey,
      depDayIdx,
      retDayIdx,
      depDayLabel,
      retDayLabel,
      comboLabel: `${depDayLabel} 출발 → ${retDayLabel} 귀국`,
      shortLabel: `${depDayLabel}→${retDayLabel}`,
      minListedPrice: best.listedPrice,
      minRealPayPrice,
      avgPrice,
      count: list.length,
      isMidweekSweetSpot,
      isCheapestOverall: false,
      bestOffer: best,
    });
  }

  summaries.sort((a, b) => a.minListedPrice - b.minListedPrice);
  if (summaries.length > 0) {
    summaries[0].isCheapestOverall = true;
  }
  return summaries;
}

export interface UnexpectedDealRecommendation {
  countryCode: string;
  countryNameKo: string;
  benchmarkCityNameKo: string;
  benchmarkPrice: number;
  recommendedOffer: EnrichedFlightOffer;
  savingsAmount: number;
  savingsPercent: number;
}

/**
 * Recommends unexpectedly cheap regional cities compared to expensive major hubs
 * within the same country (Section 3-3).
 */
export function buildUnexpectedRecommendations(
  offers: EnrichedFlightOffer[],
  cities: City[],
  tripType: 'roundtrip' | 'oneway',
  excludedCountryCodes: string[] = [],
  minDaysUntilDeparture: number = 10
): UnexpectedDealRecommendation[] {
  const minDays = Math.max(10, minDaysUntilDeparture);
  const excludedSet = new Set(excludedCountryCodes.map((c) => c.trim().toUpperCase()).filter(Boolean));
  const cityMap = new Map(cities.map((c) => [c.code, c]));
  const validOffers = offers.filter((o) => {
    const cityCountry = (cityMap.get(o.arrivalCityCode)?.countryCode ?? o.countryCode).toUpperCase();
    const offerCountry = o.countryCode.toUpperCase();
    return (
      o.tripType === tripType &&
      o.isDirect &&
      o.daysUntilDeparture >= minDays &&
      o.availabilityStatus !== '가격 확인 불가' &&
      !excludedSet.has(offerCountry) &&
      !excludedSet.has(cityCountry)
    );
  });

  // Group by country
  const byCountry = new Map<string, EnrichedFlightOffer[]>();
  for (const offer of validOffers) {
    const arr = byCountry.get(offer.countryCode) ?? [];
    arr.push(offer);
    byCountry.set(offer.countryCode, arr);
  }

  const recommendations: UnexpectedDealRecommendation[] = [];

  for (const [countryCode, countryOffers] of byCountry.entries()) {
    if (excludedSet.has(countryCode.toUpperCase())) continue;
    const hubOffers = countryOffers.filter((o) => cityMap.get(o.arrivalCityCode)?.isMajorHub);
    const nonHubOffers = countryOffers.filter((o) => !cityMap.get(o.arrivalCityCode)?.isMajorHub);

    if (hubOffers.length === 0 || nonHubOffers.length === 0) continue;

    // Lowest price of the major hubs in that country as benchmark
    const cheapestHub = [...hubOffers].sort((a, b) => a.listedPrice - b.listedPrice)[0];
    const sortedNonHubs = [...nonHubOffers].sort((a, b) => a.listedPrice - b.listedPrice);

    for (const alt of sortedNonHubs.slice(0, 2)) {
      const savingsAmount = cheapestHub.listedPrice - alt.listedPrice;
      const savingsPercent = Math.round((savingsAmount / cheapestHub.listedPrice) * 1000) / 10;
      if (savingsAmount >= 30000 && savingsPercent >= 15) {
        recommendations.push({
          countryCode,
          countryNameKo: alt.countryNameKo,
          benchmarkCityNameKo: cheapestHub.cityNameKo,
          benchmarkPrice: cheapestHub.listedPrice,
          recommendedOffer: alt,
          savingsAmount,
          savingsPercent,
        });
      }
    }
  }

  return recommendations.sort((a, b) => b.savingsPercent - a.savingsPercent);
}

export interface BookingSourceMeta {
  provider: 'google_flights' | 'aviasales' | 'airline_official' | 'unknown';
  providerLabel: string;
  ctaLabel: string;
  cacheDateText: string | null;
  isCachedUnverified: boolean;
}

export function getBookingSourceMeta(
  bookingUrl: string,
  dataSource?: string,
  isTestData?: boolean
): BookingSourceMeta {
  const lowerUrl = (bookingUrl || '').toLowerCase();
  let cacheDateText: string | null = null;
  const match = lowerUrl.match(/search_date=(\d{2})(\d{2})(\d{4})/);
  if (match) {
    cacheDateText = `${match[3]}-${match[2]}-${match[1]}`;
  }

  if (lowerUrl.includes('google.com/travel/flights') || (dataSource ?? '').includes('Google Flights')) {
    return {
      provider: 'google_flights',
      providerLabel: 'Google Flights (실시간 좌석·가격 확인)',
      ctaLabel: 'Google Flights에서 예약 확인',
      cacheDateText: null,
      isCachedUnverified: false,
    };
  }
  if (lowerUrl.includes('aviasales.com') || (dataSource ?? '').includes('Travelpayouts')) {
    return {
      provider: 'aviasales',
      providerLabel: 'Aviasales (Travelpayouts 캐시 검색)',
      ctaLabel: 'Aviasales에서 이 가격 확인',
      cacheDateText,
      isCachedUnverified: true,
    };
  }
  if (isTestData) {
    return {
      provider: 'airline_official',
      providerLabel: '테스트 예시 데이터 (실제 좌석 미조회)',
      ctaLabel: '항공사 사이트로 이동',
      cacheDateText: null,
      isCachedUnverified: true,
    };
  }
  return {
    provider: 'airline_official',
    providerLabel: dataSource || '항공사/예약처 링크',
    ctaLabel: '예약 페이지 바로가기',
    cacheDateText,
    isCachedUnverified: false,
  };
}

export interface FlightComparisonUrls {
  naverFlightsUrl: string;
  skyscannerUrl: string;
  routeSummary: string;
}

export function buildFlightComparisonUrls(
  flight: Pick<
    FlightOffer,
    | 'departureAirport'
    | 'arrivalAirportCode'
    | 'tripType'
    | 'departureDate'
    | 'returnDepartureDate'
    | 'returnArrivalDate'
    | 'returnDate'
  >
): FlightComparisonUrls {
  const origin = (flight.departureAirport || 'ICN').trim().toUpperCase();
  const dest = (flight.arrivalAirportCode || '').trim().toUpperCase();
  const depDate = (flight.departureDate || '').trim();
  const depCompact = depDate.replace(/-/g, '');
  const depYYMMDD = depCompact.length === 8 ? depCompact.slice(2) : depCompact;

  const rawReturnDate =
    flight.tripType === 'roundtrip'
      ? (flight.returnDepartureDate ?? flight.returnDate ?? flight.returnArrivalDate ?? '').trim()
      : '';
  const retCompact = rawReturnDate.replace(/-/g, '');
  const retYYMMDD = retCompact.length === 8 ? retCompact.slice(2) : retCompact;

  const isRoundtrip = flight.tripType === 'roundtrip' && retCompact.length === 8;

  const naverFlightsUrl = isRoundtrip
    ? `https://flight.naver.com/flights/international/${origin}-${dest}-${depCompact}/${dest}-${origin}-${retCompact}?adult=1&isDirect=true&fareType=Y`
    : `https://flight.naver.com/flights/international/${origin}-${dest}-${depCompact}?adult=1&isDirect=true&fareType=Y`;

  const skyscannerUrl = isRoundtrip
    ? `https://www.skyscanner.co.kr/transport/flights/${origin.toLowerCase()}/${dest.toLowerCase()}/${depYYMMDD}/${retYYMMDD}/?adults=1&cabinclass=economy&rtn=1&preferdirects=true`
    : `https://www.skyscanner.co.kr/transport/flights/${origin.toLowerCase()}/${dest.toLowerCase()}/${depYYMMDD}/?adults=1&cabinclass=economy&rtn=0&preferdirects=true`;

  const routeSummary = isRoundtrip
    ? `${origin} ↔ ${dest} · ${depDate} ~ ${rawReturnDate} · 직항`
    : `${origin} → ${dest} · ${depDate} 편도 · 직항`;

  return {
    naverFlightsUrl,
    skyscannerUrl,
    routeSummary,
  };
}

export function getRadarEffectivePrice(
  offer: Pick<FlightOffer, 'listedPrice' | 'checkedBaggageIncluded' | 'checkedBaggageFee'>,
  includeBaggage: boolean
): number {
  return includeBaggage && !offer.checkedBaggageIncluded
    ? offer.listedPrice + offer.checkedBaggageFee
    : offer.listedPrice;
}

export function doesOfferMatchRadar(
  offer: EnrichedFlightOffer,
  rule: CustomRadarRule,
  minDaysUntilDeparture: number = 10
): boolean {
  if (!offer.isDirect || offer.availabilityStatus === '가격 확인 불가') return false;
  if (offer.daysUntilDeparture < Math.max(10, minDaysUntilDeparture)) return false;
  if (offer.tripType !== rule.tripType) return false;

  if (rule.origins.length > 0 && !rule.origins.includes(offer.departureAirport)) return false;
  if (rule.countryCodes.length > 0 && !rule.countryCodes.includes(offer.countryCode.toUpperCase())) {
    return false;
  }
  if (rule.cityCodes.length > 0 && !rule.cityCodes.includes(offer.arrivalCityCode)) {
    return false;
  }

  if (rule.mode === 'fixed_date') {
    if (rule.fixedDepartureDate && offer.departureDate !== rule.fixedDepartureDate) {
      return false;
    }
    if (rule.tripType === 'roundtrip' && rule.fixedReturnDate) {
      const offerRet = offer.returnArrivalDate ?? offer.returnDate ?? offer.returnDepartureDate;
      if (offerRet !== rule.fixedReturnDate) return false;
    }
    return true;
  }

  // Condition radar mode
  if (rule.dateWindowStart && offer.departureDate < rule.dateWindowStart) return false;
  if (rule.dateWindowEnd && offer.departureDate > rule.dateWindowEnd) return false;

  if (rule.departureWeekdays && rule.departureWeekdays.length > 0) {
    const dow = getWeekdayIndexKst(offer.departureDate);
    if (!rule.departureWeekdays.includes(dow)) return false;
  }

  if (rule.tripType === 'roundtrip' && (rule.minTripDays || rule.maxTripDays)) {
    const tripDays = getTripDurationDays(offer);
    if (tripDays === null) return false;
    if (rule.minTripDays && tripDays < rule.minTripDays) return false;
    if (rule.maxTripDays && tripDays > rule.maxTripDays) return false;
  }

  if (rule.primeTimeOnly && offer.scheduleTier !== 'prime' && offer.scheduleTier !== 'after_work') {
    return false;
  }

  if (
    typeof rule.maxAnnualLeaveDays === 'number' &&
    offer.requiredAnnualLeaveDays > rule.maxAnnualLeaveDays
  ) {
    return false;
  }

  return true;
}

export function findMatchingOffersForRadar(
  offers: EnrichedFlightOffer[],
  rule: CustomRadarRule,
  minDaysUntilDeparture: number = 10
): EnrichedFlightOffer[] {
  return offers
    .filter((o) => doesOfferMatchRadar(o, rule, minDaysUntilDeparture))
    .sort(
      (a, b) =>
        getRadarEffectivePrice(a, rule.includeBaggage) -
        getRadarEffectivePrice(b, rule.includeBaggage)
    );
}

export function findBestOfferForRadar(
  offers: EnrichedFlightOffer[],
  rule: CustomRadarRule,
  minDaysUntilDeparture: number = 10
): EnrichedFlightOffer | null {
  return findMatchingOffersForRadar(offers, rule, minDaysUntilDeparture)[0] ?? null;
}

export interface PriceTimingAssessment {
  sampleCount: number;
  minPrice: number;
  maxPrice: number;
  avgPrice: number;
  deltaFromPrevious: number | null;
  deltaFromMin: number;
  verdictTitle: string;
  verdictDetail: string;
  verdictTone: 'buy' | 'watch' | 'wait';
}

export function assessPriceTiming(
  priceHistory: FlightPricePoint[],
  currentPrice: number,
  targetPrice?: number
): PriceTimingAssessment {
  const points = priceHistory.length > 0 ? priceHistory : [];
  const prices = points.map((p) => p.priceKrw).concat(currentPrice);
  const minPrice = Math.min(...prices);
  const maxPrice = Math.max(...prices);
  const avgPrice = Math.round(prices.reduce((s, v) => s + v, 0) / prices.length);
  const prev = points.length >= 2 ? points[points.length - 2].priceKrw : points[0]?.priceKrw ?? null;
  const deltaFromPrevious = prev !== null ? currentPrice - prev : null;
  const deltaFromMin = currentPrice - minPrice;

  if (targetPrice && currentPrice <= targetPrice) {
    return {
      sampleCount: points.length,
      minPrice,
      maxPrice,
      avgPrice,
      deltaFromPrevious,
      deltaFromMin,
      verdictTitle: '목표가 도달 · 예매 추천 구간',
      verdictDetail: `설정한 목표가(${formatKrw(targetPrice)}) 이하이며 누적 최저가(${formatKrw(minPrice)}) 대비 +${formatKrw(deltaFromMin)} 수준입니다.`,
      verdictTone: 'buy',
    };
  }

  if (points.length >= 2 && deltaFromMin <= 10000 && currentPrice <= avgPrice) {
    return {
      sampleCount: points.length,
      minPrice,
      maxPrice,
      avgPrice,
      deltaFromPrevious,
      deltaFromMin,
      verdictTitle: '누적 최저점 부근 · 예매 검토',
      verdictDetail: `최근 ${points.length}회 추적 평균(${formatKrw(avgPrice)})보다 저렴한 최저권 구간입니다.`,
      verdictTone: 'buy',
    };
  }

  if (deltaFromPrevious !== null && deltaFromPrevious < 0) {
    return {
      sampleCount: points.length,
      minPrice,
      maxPrice,
      avgPrice,
      deltaFromPrevious,
      deltaFromMin,
      verdictTitle: '하락 추세 · 추적 유지',
      verdictDetail: `직전 기록 대비 ${formatKrw(Math.abs(deltaFromPrevious))} 하락했습니다. 목표가 도달 시 알림을 확인하세요.`,
      verdictTone: 'watch',
    };
  }

  return {
    sampleCount: points.length,
    minPrice,
    maxPrice,
    avgPrice,
    deltaFromPrevious,
    deltaFromMin,
    verdictTitle: targetPrice ? '목표가 상회 · 대기 권장' : '보통 시세 · 추이 관찰',
    verdictDetail:
      points.length <= 1
        ? '초기 추적 1회차입니다. 2~3회 이상 가격 이력을 누적하면 상승/하락 추세를 더 정확히 비교할 수 있습니다.'
        : `누적 최저가(${formatKrw(minPrice)}) 대비 ${formatKrw(deltaFromMin)} 높습니다.`,
    verdictTone: 'wait',
  };
}

export interface FscLccComparisonResult {
  currentOffer: EnrichedFlightOffer;
  counterpartOffer: EnrichedFlightOffer;
  currentWithBaggagePrice: number;
  counterpartWithBaggagePrice: number;
  lccPriceWithBaggage: number;
  fscPriceWithBaggage: number;
  diffKrw: number; // FSC - LCC(baggage)
  recommendFsc: boolean;
  headline: string;
  explanation: string;
  dateDiffDays: number;
}

export function buildFscLccComparison(
  targetOffer: EnrichedFlightOffer,
  allOffers: EnrichedFlightOffer[]
): FscLccComparisonResult | null {
  const wantedType: 'FSC' | 'LCC' = targetOffer.airlineType === 'LCC' ? 'FSC' : 'LCC';
  const candidates = allOffers.filter(
    (o) =>
      o.id !== targetOffer.id &&
      o.isDirect &&
      o.availabilityStatus !== '가격 확인 불가' &&
      o.departureAirport === targetOffer.departureAirport &&
      o.arrivalCityCode === targetOffer.arrivalCityCode &&
      o.tripType === targetOffer.tripType &&
      o.airlineType === wantedType
  );
  if (candidates.length === 0) return null;

  const priceWithBag = (o: EnrichedFlightOffer) =>
    o.checkedBaggageIncluded ? o.listedPrice : o.listedPrice + o.checkedBaggageFee;

  // Prefer close dates (within ±7 days), then lowest baggage-included total
  const nearDateCandidates = candidates.filter(
    (o) => Math.abs(diffDaysKst(targetOffer.departureDate, o.departureDate)) <= 7
  );
  const pool = nearDateCandidates.length > 0 ? nearDateCandidates : candidates;
  const bestCounterpart = [...pool].sort((a, b) => priceWithBag(a) - priceWithBag(b))[0];
  if (!bestCounterpart) return null;

  const currentWithBaggagePrice = priceWithBag(targetOffer);
  const counterpartWithBaggagePrice = priceWithBag(bestCounterpart);
  const lccOffer = targetOffer.airlineType === 'LCC' ? targetOffer : bestCounterpart;
  const fscOffer = targetOffer.airlineType === 'FSC' ? targetOffer : bestCounterpart;
  const lccPriceWithBaggage = priceWithBag(lccOffer);
  const fscPriceWithBaggage = priceWithBag(fscOffer);
  const diffKrw = fscPriceWithBaggage - lccPriceWithBaggage;
  const recommendFsc = diffKrw <= 40000;
  const dateDiffDays = Math.abs(diffDaysKst(targetOffer.departureDate, bestCounterpart.departureDate));

  const headline =
    diffKrw <= 0
      ? `FSC(${fscOffer.airlineNameKo})가 수하물 포함 LCC보다 ${formatKrw(Math.abs(diffKrw))} 더 저렴함`
      : recommendFsc
        ? `수하물 포함 시 FSC와 차액 ${formatKrw(diffKrw)} 이내 — FSC 대안 검토 권장`
        : `수하물 포함 기준 LCC가 ${formatKrw(diffKrw)} 더 저렴 (가성비 우위)`;

  const explanation =
    diffKrw <= 0
      ? `${lccOffer.airlineNameKo}(수하물 포함 ${formatKrw(lccPriceWithBaggage)})보다 ${fscOffer.airlineNameKo}(${formatKrw(fscPriceWithBaggage)})가 오히려 저렴합니다.`
      : recommendFsc
        ? `${lccOffer.airlineNameKo}에 위탁수하물(${lccOffer.checkedBaggageIncluded ? '포함' : formatKrw(lccOffer.checkedBaggageFee)})을 더하면 ${formatKrw(lccPriceWithBaggage)}로, ${fscOffer.airlineNameKo}(${formatKrw(fscPriceWithBaggage)})와 ${formatKrw(diffKrw)} 차이입니다. 기내식·좌석·시간대까지 고려하면 FSC가 유리할 수 있습니다.`
        : `${lccOffer.airlineNameKo}(수하물 포함 ${formatKrw(lccPriceWithBaggage)})가 ${fscOffer.airlineNameKo}(${formatKrw(fscPriceWithBaggage)}) 대비 ${formatKrw(diffKrw)} 절약됩니다.`;

  return {
    currentOffer: targetOffer,
    counterpartOffer: bestCounterpart,
    currentWithBaggagePrice,
    counterpartWithBaggagePrice,
    lccPriceWithBaggage,
    fscPriceWithBaggage,
    diffKrw,
    recommendFsc,
    headline,
    explanation,
    dateDiffDays,
  };
}

