export type DepartureAirportCode = 'ICN' | 'GMP' | 'CJJ' | 'PUS';
export type TripType = 'roundtrip' | 'oneway';
export type DealGrade = 'S급' | 'A급' | 'B급' | 'C급' | '일반' | '데이터 부족';
export type PriceReliability = '높음' | '보통' | '낮음';
export type AvailabilityStatus = '예약 가능 확인' | '검색 결과(미확인)' | '좌석 마감 임박' | '가격 확인 불가';
export type FeasibilityCategory =
  | '구현 완료'
  | '제한적 구현 완료'
  | '즉시 구현 가능'
  | '외부 API 연동 필요'
  | '별도 비용 발생'
  | '제한적으로 구현 가능'
  | '현재 구현 불가';

export interface Airport {
  code: string;
  nameKo: string;
  cityCode: string;
  countryCode: string;
  isDepartureOrigin: boolean;
  lat: number;
  lng: number;
}

export interface Country {
  code: string;
  nameKo: string;
  region: string;
  isActive: boolean;
}

export interface City {
  code: string;
  nameKo: string;
  countryCode: string;
  airportCode: string;
  isMajorHub: boolean;
  lat: number;
  lng: number;
  directAirportsFromKr: DepartureAirportCode[];
}

export interface Airline {
  code: string;
  nameKo: string;
  type: 'FSC' | 'LCC';
  officialUrl: string;
  isMonitored: boolean;
  supportsEasyPay: string[];
  appOnlyDiscount: boolean;
}

export interface FlightPricePoint {
  dateKst: string; // YYYY-MM-DD
  priceKrw: number;
  source: string;
}

export interface FlightOffer {
  id: string;
  routeKey: string; // e.g. ICN-KIX-roundtrip
  departureAirport: DepartureAirportCode;
  arrivalCityCode: string;
  arrivalAirportCode: string;
  countryCode: string;
  tripType: TripType;
  departureDate: string; // YYYY-MM-DD (출발 공항 현지 날짜, >= today + 10 KST)
  arrivalDate?: string; // YYYY-MM-DD (도착 공항 현지 날짜)
  returnDate?: string; // YYYY-MM-DD (귀국 도착 공항[한국] 현지 날짜)
  returnDepartureDate?: string; // YYYY-MM-DD (귀국편 출발 공항 현지 날짜)
  returnDepartureTime?: string; // HH:mm (귀국편 출발 공항 현지 시각)
  returnArrivalDate?: string; // YYYY-MM-DD (귀국편 도착 공항[한국] 현지 날짜)
  returnArrivalTime?: string; // HH:mm (귀국편 도착 공항[한국] 현지 시각)
  airlineCode: string;
  flightNumber: string;
  returnFlightNumber?: string;
  departureTime: string; // HH:mm (출발 공항 현지 시각)
  arrivalTime: string; // HH:mm (도착 공항 현지 시각)
  durationMinutes: number;
  returnDurationMinutes?: number;
  isDirect: boolean; // Always true for system core search
  passengers: number; // Default 1 adult
  baseFare: number;
  fuelSurcharge: number;
  airportTaxes: number;
  checkedBaggageIncluded: boolean;
  checkedBaggageSpec: string; // e.g. "위탁 15kg 포함" or "미포함 (기내 10kg)"
  checkedBaggageFee: number; // Added if user wants baggage on fare without baggage
  listedPrice: number; // baseFare + fuelSurcharge + airportTaxes (표시 최저가)
  refundPolicy: string;
  changePolicy: string;
  bookingUrl: string;
  dataSource: string;
  isTestData: boolean;
  availabilityStatus: AvailabilityStatus;
  reliability: PriceReliability;
  collectedAtKst: string; // ISO or YYYY-MM-DD HH:mm KST
  baselineAvgPrice: number; // 30d/60d historical avg for same route/tripType/baggage
  previousPrice: number; // last scan price
  sampleCount: number; // number of historical samples
  priceHistory: FlightPricePoint[];
  matchedPromoTitle?: string;
  matchedPromoUrl?: string;
}

export interface Promotion {
  id: string;
  airlineCode: string;
  title: string;
  category: '공식 특가' | '단기 프로모션' | '앱 전용 쿠폰' | '특정 노선 할인' | '카드사 제휴';
  discountText: string;
  couponAmountKrw: number;
  applicableRoutes: string[]; // 'ALL' or city codes
  applicableChannel: '공식웹' | '공식앱' | '웹/앱 공통';
  applicableCardIssuers?: string[]; // e.g. ['KB국민카드', '삼성카드']
  validFrom: string;
  validUntil: string;
  travelPeriod: string;
  isVerifiedOnFare: boolean;
  officialUrl: string;
  notes: string;
  sourceType?: 'manual' | 'rss_auto';
  sourceArticleUrl?: string;
}

export interface PromoNewsItem {
  id: string;
  title: string;
  sourceName: string;
  articleUrl: string;
  publishedAtKst: string;
  collectedAtKst: string;
  airlineCode: string | null;
  airlineNameKo: string;
  matchedCityCodes: string[];
  matchedCountryCodes: string[];
  departureAirports: DepartureAirportCode[];
  travelPeriodStart?: string;
  travelPeriodEnd?: string;
  travelPeriodText: string;
  promoPriceKrw?: number;
  discountText: string;
  promoKeywords: string[];
  verificationStatus:
    | '실제 특가 확인됨'
    | '시세 일치(일반)'
    | '해당 기간 미확인'
    | '제외 국가'
    | '검증 대기';
  verificationSummary: string;
  matchedOffersCount: number;
  matchedBestPrice?: number;
  matchedBestOfferId?: string;
  matchedDealGrade?: DealGrade;
  linkedPromotionId?: string;
}

export interface CreditCard {
  id: string;
  issuer: 'KB국민카드' | '삼성카드' | '현대카드' | string;
  productName: string;
  discountRatePercent: number;
  discountCapKrw: number;
  minSpendKrw: number;
  applicableAirlines: string[]; // ['ALL'] or airline codes
  applicableChannel: string; // e.g. '항공사 공식 홈페이지/앱'
  prevMonthReqMet: boolean;
  prevMonthReqText: string;
  promoPeriod: string;
  discountMethod: '즉시할인' | '청구할인' | '캐시백';
  isVerified: boolean;
  isActive: boolean;
  paymentNotes: string;
}

export interface WatchlistItem {
  id: string;
  departureAirport: DepartureAirportCode;
  cityCode: string;
  countryCode: string;
  tripType: TripType;
  includeBaggage: boolean;
  targetPriceKrw: number;
  dateRangeStart: string;
  dateRangeEnd: string;
  createdAtKst: string;
  lastCheckedKst: string;
  isActive: boolean;
}

export interface NotificationItem {
  id: string;
  title: string;
  routeLabel: string;
  departureDate: string;
  departureTime?: string;
  arrivalDate?: string;
  arrivalTime?: string;
  returnDate?: string;
  returnDepartureDate?: string;
  returnDepartureTime?: string;
  returnArrivalDate?: string;
  returnArrivalTime?: string;
  airlineName: string;
  isDirect: boolean;
  currentPrice: number;
  baselinePrice: number;
  discountRate: number;
  dealGrade: DealGrade;
  baggageText: string;
  reliability: PriceReliability;
  checkedTimeKst: string;
  bookingUrl: string;
  channel: '웹브라우저' | '이메일' | '텔레그램';
  reason:
    | '목표가격 도달'
    | '급격한 가격 하락'
    | '신규 S급 특가'
    | 'S급·A급 특가 자동 감지'
    | '맞춤 레이더 달성'
    | '고정 일정 가격 하락';
  isRead: boolean;
  isTestData: boolean;
  createdAtKst: string;
}

export type CustomRadarMode = 'fixed_date' | 'condition';

export interface CustomRadarRule {
  id: string;
  name: string;
  mode: CustomRadarMode;
  origins: DepartureAirportCode[];
  countryCodes: string[];
  cityCodes: string[];
  tripType: TripType;
  fixedDepartureDate?: string;
  fixedReturnDate?: string;
  dateWindowStart?: string;
  dateWindowEnd?: string;
  departureWeekdays?: number[];
  minTripDays?: number;
  maxTripDays?: number;
  primeTimeOnly?: boolean;
  maxAnnualLeaveDays?: number;
  includeBaggage: boolean;
  targetPriceKrw: number;
  isActive: boolean;
  createdAtKst: string;
  lastCheckedKst: string;
  priceHistory: FlightPricePoint[];
  lastMatchedOfferId?: string;
  lastMatchedPriceKrw?: number;
  lastMatchedSummary?: string;
}

export type LccMonitorStatus = '공홈 직접 감지' | '공식 공지·기사 연동' | '직접 확인 필요';

export interface LccPromoFeedItem {
  airlineCode: string;
  airlineNameKo: string;
  hubAirports: DepartureAirportCode[];
  promoPageUrl: string;
  status: LccMonitorStatus;
  httpStatus?: number;
  detectedTitles: string[];
  detectedDiscountText: string;
  matchedCityCodes: string[];
  matchedOffersCount: number;
  matchedBestPrice?: number;
  matchedBestOfferId?: string;
  checkedAtKst: string;
  note: string;
}

export interface SearchLog {
  id: string;
  mode: '전체 탐색' | '집중 추적' | '프로모션 확인';
  executedAtKst: string;
  source: string;
  routesScanned: number;
  offersFound: number;
  status: '성공' | '부분 성공' | '실패';
  errorMessage?: string;
  durationMs: number;
}

export interface UserSettings {
  selectedAirports: DepartureAirportCode[];
  excludedCountryCodes: string[];
  searchWindowDays: 30 | 60 | 90 | 180;
  minDaysUntilDeparture: number; // Enforced >= 10
  maxTicketPriceKrw: number; // 성인 1인 왕복 최대 예산
  maxOnewayPriceKrw: number; // 성인 1인 편도 최대 예산
  minDiscountRatePercent: number;
  watchlistMaxCount: number; // Default 5, expandable
  defaultTripType: TripType;
  requireCheckedBaggage: boolean;
  alertChannels: {
    webBrowser: boolean;
    email: boolean;
    emailAddress: string;
    telegram: boolean;
    telegramChatId: string;
    autoAlertGrades?: DealGrade[];
  };
  scanSchedules: {
    fullExplorePerDay: number; // Default 2
    watchlistIntervalHours: number; // 1~3 hours
    promoChecksPerDay: number; // Default 2
  };
  airportDefaultsVersion?: number;
}

export interface FeasibilityItem {
  id: number;
  topic: string;
  category: FeasibilityCategory;
  initialFeasibility?: string;
  summary: string;
  details: string;
  implementedFeatures?: string[];
  limitationsOrNextAction?: string;
  alternativeOrArchitecture: string;
}

export interface IntegrationStatus {
  travelpayoutsConfigured: boolean;
  serpapiConfigured: boolean;
  telegramConfigured: boolean;
  telegramTokenConfigured: boolean;
  emailWebhookConfigured: boolean;
  activeMode: 'TEST_DATA' | 'HYBRID_LIVE';
  todayKst: string;
  minDepartureDateKst: string;
}

export interface CardFlightAssociation {
  cardId: string;
  issuer: string;
  productName: string;
  benefitSummary: string;
  estimatedDiscountKrw: number;
  isEligibleChecked: boolean;
  sourceLabel: string;
}

export interface RealPayBreakdown {
  listedPrice: number;
  baggageAddedFee: number;
  couponDiscount: number;
  verifiedCardDiscount: number;
  unverifiedEstimatedDiscount: number;
  appliedCardName: string | null;
  appliedCouponTitle: string | null;
  estimatedFinalPrice: number;
  cardConditionWarning: string | null;
  associatedCards: CardFlightAssociation[];
}

export interface EnrichedFlightOffer extends FlightOffer {
  cityNameKo: string;
  countryNameKo: string;
  airlineNameKo: string;
  airlineType: 'FSC' | 'LCC';
  discountRate: number; // vs effectiveBaselinePrice
  recentDropRate: number; // vs previousPrice
  recentDropAmount: number;
  dealGrade: DealGrade;
  effectiveBaselinePrice: number;
  historicalBaselinePrice: number;
  baselineSourceLabel: string;
  baselineTier: 'season_stay' | 'stay' | 'season' | 'route_fallback' | 'insufficient';
  seasonLabel: string;
  stayGroupLabel: string;
  realPayDiscountRate: number;
  realPayDealGrade: DealGrade;
  daysUntilDeparture: number;
  scheduleTier: 'prime' | 'after_work' | 'regular' | 'off_peak';
  scheduleLabel: string;
  scheduleScore: number;
  requiredAnnualLeaveDays: number;
  holidayNamesInTrip: string[];
  isAfterWorkDeparture: boolean;
  realPay: RealPayBreakdown;
}

export interface BootstrapPayload {
  airports: Airport[];
  countries: Country[];
  cities: City[];
  airlines: Airline[];
  flights: FlightOffer[];
  promotions: Promotion[];
  promoNews: PromoNewsItem[];
  lastPromoScanAtKst?: string;
  lccMonitorFeeds?: LccPromoFeedItem[];
  lastLccScanAtKst?: string;
  creditCards: CreditCard[];
  watchlist: WatchlistItem[];
  customRadars?: CustomRadarRule[];
  notifications: NotificationItem[];
  searchLogs: SearchLog[];
  settings: UserSettings;
  feasibilityReport: FeasibilityItem[];
  integrationStatus: IntegrationStatus;
}

export interface VerifyFlightResponse {
  verified: boolean;
  status:
    | 'VERIFIED_AVAILABLE'
    | 'PRICE_CHANGED'
    | 'SOLD_OUT_OR_UNAVAILABLE'
    | 'CARRIER_NOT_ON_GOOGLE_FLIGHTS'
    | 'API_NOT_CONFIGURED';
  airlineNotIndexed?: boolean;
  message: string;
  checkedAtKst: string;
  previousPrice?: number;
  livePrice?: number;
  priceDeltaKrw?: number;
  googleFlightsUrl?: string;
  matchedOffer: FlightOffer | null;
  liveOffers: FlightOffer[];
  removedOfferId?: string;
}

