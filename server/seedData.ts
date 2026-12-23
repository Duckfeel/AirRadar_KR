import {
  Airline,
  Airport,
  BootstrapPayload,
  City,
  Country,
  CreditCard,
  Promotion,
  UserSettings,
} from '../src/types/flight';
import { addDaysKst, getTodayKstDateString } from '../src/utils/flightCalc';
import { FEASIBILITY_REPORT } from './feasibility';

export const SEED_AIRPORTS: Airport[] = [
  { code: 'ICN', nameKo: '인천국제공항', cityCode: 'SEL', countryCode: 'KR', isDepartureOrigin: true, lat: 37.4602, lng: 126.4407 },
  { code: 'GMP', nameKo: '김포국제공항', cityCode: 'SEL', countryCode: 'KR', isDepartureOrigin: true, lat: 37.5587, lng: 126.7945 },
  { code: 'CJJ', nameKo: '청주국제공항', cityCode: 'CJJ', countryCode: 'KR', isDepartureOrigin: true, lat: 36.717, lng: 127.4991 },
  { code: 'PUS', nameKo: '김해국제공항', cityCode: 'PUS', countryCode: 'KR', isDepartureOrigin: true, lat: 35.1795, lng: 128.9382 },
  { code: 'NRT', nameKo: '도쿄 나리타', cityCode: 'TYO', countryCode: 'JP', isDepartureOrigin: false, lat: 35.772, lng: 140.3929 },
  { code: 'HND', nameKo: '도쿄 하네다', cityCode: 'TYO', countryCode: 'JP', isDepartureOrigin: false, lat: 35.5494, lng: 139.7798 },
  { code: 'KIX', nameKo: '오사카 간사이', cityCode: 'OSA', countryCode: 'JP', isDepartureOrigin: false, lat: 34.432, lng: 135.2304 },
  { code: 'FUK', nameKo: '후쿠오카', cityCode: 'FUK', countryCode: 'JP', isDepartureOrigin: false, lat: 33.5859, lng: 130.4507 },
  { code: 'CTS', nameKo: '삿포로 신치토세', cityCode: 'SPK', countryCode: 'JP', isDepartureOrigin: false, lat: 42.7752, lng: 141.6923 },
  { code: 'NGO', nameKo: '나고야 주부', cityCode: 'NGO', countryCode: 'JP', isDepartureOrigin: false, lat: 34.8584, lng: 136.8054 },
  { code: 'OKA', nameKo: '오키나와 나하', cityCode: 'OKA', countryCode: 'JP', isDepartureOrigin: false, lat: 26.1958, lng: 127.6458 },
  { code: 'KKJ', nameKo: '기타큐슈', cityCode: 'KKJ', countryCode: 'JP', isDepartureOrigin: false, lat: 33.8386, lng: 131.0322 },
  { code: 'HIJ', nameKo: '히로시마', cityCode: 'HIJ', countryCode: 'JP', isDepartureOrigin: false, lat: 34.4361, lng: 132.9194 },
  { code: 'IBR', nameKo: '이바라키', cityCode: 'IBR', countryCode: 'JP', isDepartureOrigin: false, lat: 36.1811, lng: 140.4156 },
  { code: 'KMJ', nameKo: '구마모토', cityCode: 'KMJ', countryCode: 'JP', isDepartureOrigin: false, lat: 32.8372, lng: 130.855 },
  { code: 'MYJ', nameKo: '마쓰야마', cityCode: 'MYJ', countryCode: 'JP', isDepartureOrigin: false, lat: 33.8272, lng: 132.6997 },
  { code: 'FKS', nameKo: '후쿠시마', cityCode: 'FKS', countryCode: 'JP', isDepartureOrigin: false, lat: 37.2275, lng: 140.4306 },
  { code: 'OBO', nameKo: '오비히로', cityCode: 'OBO', countryCode: 'JP', isDepartureOrigin: false, lat: 42.7333, lng: 143.2172 },
  { code: 'TAK', nameKo: '다카마쓰', cityCode: 'TAK', countryCode: 'JP', isDepartureOrigin: false, lat: 34.2142, lng: 134.0156 },
  { code: 'UKB', nameKo: '고베', cityCode: 'UKB', countryCode: 'JP', isDepartureOrigin: false, lat: 34.6328, lng: 135.2239 },
  { code: 'TPE', nameKo: '타이베이 타오위안', cityCode: 'TPE', countryCode: 'TW', isDepartureOrigin: false, lat: 25.0797, lng: 121.2342 },
  { code: 'TSA', nameKo: '타이베이 숭산', cityCode: 'TPE', countryCode: 'TW', isDepartureOrigin: false, lat: 25.0697, lng: 121.5524 },
  { code: 'KHH', nameKo: '가오슝', cityCode: 'KHH', countryCode: 'TW', isDepartureOrigin: false, lat: 22.5771, lng: 120.3502 },
  { code: 'PVG', nameKo: '상하이 푸둥', cityCode: 'SHA', countryCode: 'CN', isDepartureOrigin: false, lat: 31.1443, lng: 121.8083 },
  { code: 'TAO', nameKo: '칭다오 자오둥', cityCode: 'TAO', countryCode: 'CN', isDepartureOrigin: false, lat: 36.3642, lng: 120.0972 },
  { code: 'DAD', nameKo: '다낭', cityCode: 'DAD', countryCode: 'VN', isDepartureOrigin: false, lat: 16.0439, lng: 108.1992 },
  { code: 'CXR', nameKo: '나트랑 깜란', cityCode: 'NHA', countryCode: 'VN', isDepartureOrigin: false, lat: 11.9982, lng: 109.2194 },
  { code: 'SGN', nameKo: '호치민 탄손녓', cityCode: 'SGN', countryCode: 'VN', isDepartureOrigin: false, lat: 10.8188, lng: 106.6519 },
  { code: 'BKK', nameKo: '방콕 수완나품', cityCode: 'BKK', countryCode: 'TH', isDepartureOrigin: false, lat: 13.69, lng: 100.7501 },
  { code: 'CNX', nameKo: '치앙마이', cityCode: 'CNX', countryCode: 'TH', isDepartureOrigin: false, lat: 18.7668, lng: 98.9626 },
  { code: 'CEB', nameKo: '세부 막탄', cityCode: 'CEB', countryCode: 'PH', isDepartureOrigin: false, lat: 10.3075, lng: 123.9794 },
  { code: 'CRK', nameKo: '클락', cityCode: 'CRK', countryCode: 'PH', isDepartureOrigin: false, lat: 15.186, lng: 120.5597 },
  { code: 'HKG', nameKo: '홍콩 첵랍콕', cityCode: 'HKG', countryCode: 'HK', isDepartureOrigin: false, lat: 22.308, lng: 113.9185 },
  { code: 'MFM', nameKo: '마카오', cityCode: 'MFM', countryCode: 'MO', isDepartureOrigin: false, lat: 22.1496, lng: 113.5919 },
  { code: 'KUL', nameKo: '쿠알라룸푸르', cityCode: 'KUL', countryCode: 'MY', isDepartureOrigin: false, lat: 2.7456, lng: 101.7099 },
  { code: 'SIN', nameKo: '싱가포르 창이', cityCode: 'SIN', countryCode: 'SG', isDepartureOrigin: false, lat: 1.3644, lng: 103.9915 },
];

export const SEED_COUNTRIES: Country[] = [
  { code: 'JP', nameKo: '일본', region: '동북아시아', isActive: true },
  { code: 'TW', nameKo: '대만', region: '동북아시아', isActive: true },
  { code: 'CN', nameKo: '중국', region: '동북아시아', isActive: true },
  { code: 'VN', nameKo: '베트남', region: '동남아시아', isActive: true },
  { code: 'TH', nameKo: '태국', region: '동남아시아', isActive: true },
  { code: 'PH', nameKo: '필리핀', region: '동남아시아', isActive: true },
  { code: 'HK', nameKo: '홍콩', region: '동북아시아', isActive: true },
  { code: 'MO', nameKo: '마카오', region: '동북아시아', isActive: true },
  { code: 'MY', nameKo: '말레이시아', region: '동남아시아', isActive: true },
  { code: 'SG', nameKo: '싱가포르', region: '동남아시아', isActive: true },
];

export const SEED_CITIES: City[] = [
  { code: 'TYO', nameKo: '도쿄', countryCode: 'JP', airportCode: 'NRT', isMajorHub: true, lat: 35.6762, lng: 139.6503, directAirportsFromKr: ['ICN', 'GMP', 'CJJ', 'PUS'] },
  { code: 'OSA', nameKo: '오사카', countryCode: 'JP', airportCode: 'KIX', isMajorHub: true, lat: 34.6937, lng: 135.5023, directAirportsFromKr: ['ICN', 'GMP', 'CJJ', 'PUS'] },
  { code: 'FUK', nameKo: '후쿠오카', countryCode: 'JP', airportCode: 'FUK', isMajorHub: true, lat: 33.5902, lng: 130.4017, directAirportsFromKr: ['ICN', 'CJJ', 'PUS'] },
  { code: 'SPK', nameKo: '삿포로', countryCode: 'JP', airportCode: 'CTS', isMajorHub: true, lat: 43.0618, lng: 141.3545, directAirportsFromKr: ['ICN', 'CJJ', 'PUS'] },
  { code: 'NGO', nameKo: '나고야', countryCode: 'JP', airportCode: 'NGO', isMajorHub: false, lat: 35.1815, lng: 136.9066, directAirportsFromKr: ['ICN', 'CJJ', 'PUS'] },
  { code: 'OKA', nameKo: '오키나와', countryCode: 'JP', airportCode: 'OKA', isMajorHub: false, lat: 26.2124, lng: 127.6809, directAirportsFromKr: ['ICN', 'CJJ', 'PUS'] },
  { code: 'KKJ', nameKo: '기타큐슈', countryCode: 'JP', airportCode: 'KKJ', isMajorHub: false, lat: 33.8835, lng: 130.8752, directAirportsFromKr: ['ICN', 'CJJ'] },
  { code: 'HIJ', nameKo: '히로시마', countryCode: 'JP', airportCode: 'HIJ', isMajorHub: false, lat: 34.3853, lng: 132.4553, directAirportsFromKr: ['ICN', 'CJJ'] },
  { code: 'IBR', nameKo: '이바라키', countryCode: 'JP', airportCode: 'IBR', isMajorHub: false, lat: 36.3418, lng: 140.4468, directAirportsFromKr: ['CJJ'] },
  { code: 'KMJ', nameKo: '구마모토', countryCode: 'JP', airportCode: 'KMJ', isMajorHub: false, lat: 32.8031, lng: 130.7079, directAirportsFromKr: ['ICN', 'CJJ', 'PUS'] },
  { code: 'MYJ', nameKo: '마쓰야마', countryCode: 'JP', airportCode: 'MYJ', isMajorHub: false, lat: 33.8392, lng: 132.7657, directAirportsFromKr: ['ICN', 'CJJ', 'PUS'] },
  { code: 'FKS', nameKo: '후쿠시마', countryCode: 'JP', airportCode: 'FKS', isMajorHub: false, lat: 37.7608, lng: 140.4747, directAirportsFromKr: ['CJJ'] },
  { code: 'OBO', nameKo: '오비히로', countryCode: 'JP', airportCode: 'OBO', isMajorHub: false, lat: 42.9239, lng: 143.1961, directAirportsFromKr: ['CJJ'] },
  { code: 'TAK', nameKo: '다카마쓰', countryCode: 'JP', airportCode: 'TAK', isMajorHub: false, lat: 34.3428, lng: 134.0466, directAirportsFromKr: ['ICN', 'PUS'] },
  { code: 'UKB', nameKo: '고베', countryCode: 'JP', airportCode: 'UKB', isMajorHub: false, lat: 34.6901, lng: 135.1955, directAirportsFromKr: ['ICN'] },
  { code: 'TPE', nameKo: '타이베이', countryCode: 'TW', airportCode: 'TPE', isMajorHub: true, lat: 25.033, lng: 121.5654, directAirportsFromKr: ['ICN', 'GMP', 'CJJ', 'PUS'] },
  { code: 'KHH', nameKo: '가오슝', countryCode: 'TW', airportCode: 'KHH', isMajorHub: false, lat: 22.6273, lng: 120.3014, directAirportsFromKr: ['ICN', 'PUS'] },
  { code: 'SHA', nameKo: '상하이', countryCode: 'CN', airportCode: 'PVG', isMajorHub: true, lat: 31.2304, lng: 121.4737, directAirportsFromKr: ['ICN', 'GMP', 'PUS'] },
  { code: 'TAO', nameKo: '칭다오', countryCode: 'CN', airportCode: 'TAO', isMajorHub: false, lat: 36.0671, lng: 120.3826, directAirportsFromKr: ['ICN', 'CJJ', 'PUS'] },
  { code: 'DAD', nameKo: '다낭', countryCode: 'VN', airportCode: 'DAD', isMajorHub: false, lat: 16.0544, lng: 108.2022, directAirportsFromKr: ['ICN', 'CJJ', 'PUS'] },
  { code: 'NHA', nameKo: '나트랑', countryCode: 'VN', airportCode: 'CXR', isMajorHub: false, lat: 12.2388, lng: 109.1967, directAirportsFromKr: ['ICN', 'PUS'] },
  { code: 'SGN', nameKo: '호치민', countryCode: 'VN', airportCode: 'SGN', isMajorHub: true, lat: 10.8231, lng: 106.6297, directAirportsFromKr: ['ICN', 'PUS'] },
  { code: 'BKK', nameKo: '방콕', countryCode: 'TH', airportCode: 'BKK', isMajorHub: true, lat: 13.7563, lng: 100.5018, directAirportsFromKr: ['ICN', 'PUS'] },
  { code: 'CNX', nameKo: '치앙마이', countryCode: 'TH', airportCode: 'CNX', isMajorHub: false, lat: 18.7883, lng: 98.9853, directAirportsFromKr: ['ICN', 'PUS'] },
  { code: 'CEB', nameKo: '세부', countryCode: 'PH', airportCode: 'CEB', isMajorHub: true, lat: 10.3157, lng: 123.8854, directAirportsFromKr: ['ICN', 'PUS'] },
  { code: 'CRK', nameKo: '클락', countryCode: 'PH', airportCode: 'CRK', isMajorHub: false, lat: 15.185, lng: 120.55, directAirportsFromKr: ['ICN', 'CJJ', 'PUS'] },
  { code: 'HKG', nameKo: '홍콩', countryCode: 'HK', airportCode: 'HKG', isMajorHub: true, lat: 22.3193, lng: 114.1694, directAirportsFromKr: ['ICN', 'PUS'] },
  { code: 'MFM', nameKo: '마카오', countryCode: 'MO', airportCode: 'MFM', isMajorHub: false, lat: 22.1987, lng: 113.5439, directAirportsFromKr: ['ICN', 'PUS'] },
  { code: 'KUL', nameKo: '쿠알라룸푸르', countryCode: 'MY', airportCode: 'KUL', isMajorHub: true, lat: 3.139, lng: 101.6869, directAirportsFromKr: ['ICN'] },
  { code: 'SIN', nameKo: '싱가포르', countryCode: 'SG', airportCode: 'SIN', isMajorHub: true, lat: 1.3521, lng: 103.8198, directAirportsFromKr: ['ICN', 'PUS'] },
];

export const SEED_AIRLINES: Airline[] = [
  { code: 'KE', nameKo: '대한항공', type: 'FSC', officialUrl: 'https://www.koreanair.com/kr/ko', isMonitored: true, supportsEasyPay: ['삼성페이', '카카오페이', '네이버페이'], appOnlyDiscount: false },
  { code: 'OZ', nameKo: '아시아나항공', type: 'FSC', officialUrl: 'https://flyasiana.com/C/KR/KO/index', isMonitored: true, supportsEasyPay: ['카카오페이', '네이버페이', '토스페이'], appOnlyDiscount: false },
  { code: 'LJ', nameKo: '진에어', type: 'LCC', officialUrl: 'https://www.jinair.com/booking/index', isMonitored: true, supportsEasyPay: ['카카오페이', '네이버페이', '토스페이'], appOnlyDiscount: true },
  { code: '7C', nameKo: '제주항공', type: 'LCC', officialUrl: 'https://www.jejuair.net/ko/main/base/index.do', isMonitored: true, supportsEasyPay: ['카카오페이', '네이버페이', '삼성페이'], appOnlyDiscount: true },
  { code: 'TW', nameKo: '티웨이항공', type: 'LCC', officialUrl: 'https://www.twayair.com/app/main', isMonitored: true, supportsEasyPay: ['카카오페이', '토스페이', '네이버페이'], appOnlyDiscount: true },
  { code: 'RF', nameKo: '에어로케이', type: 'LCC', officialUrl: 'https://www.aerok.com', isMonitored: true, supportsEasyPay: ['카카오페이', '토스페이'], appOnlyDiscount: true },
  { code: 'BX', nameKo: '에어부산', type: 'LCC', officialUrl: 'https://www.airbusan.com/content/individual/', isMonitored: true, supportsEasyPay: ['카카오페이', '네이버페이'], appOnlyDiscount: true },
  { code: 'ZE', nameKo: '이스타항공', type: 'LCC', officialUrl: 'https://www.eastarjet.com/newstar/PGWHC00001', isMonitored: true, supportsEasyPay: ['카카오페이', '토스페이', '네이버페이'], appOnlyDiscount: true },
  { code: 'RS', nameKo: '에어서울', type: 'LCC', officialUrl: 'https://flyairseoul.com/CW/ko/main.do', isMonitored: true, supportsEasyPay: ['카카오페이', '네이버페이'], appOnlyDiscount: true },
  { code: 'TR', nameKo: '스쿠트항공', type: 'LCC', officialUrl: 'https://www.flyscoot.com/ko', isMonitored: true, supportsEasyPay: ['신용카드', '페이팔'], appOnlyDiscount: false },
  { code: 'VJ', nameKo: '비엣젯항공', type: 'LCC', officialUrl: 'https://www.vietjetair.com/ko', isMonitored: true, supportsEasyPay: ['신용카드'], appOnlyDiscount: true },
  { code: 'BR', nameKo: '에바항공', type: 'FSC', officialUrl: 'https://www.evaair.com/ko-kr/index.html', isMonitored: true, supportsEasyPay: ['신용카드'], appOnlyDiscount: false },
  { code: 'MM', nameKo: '피치항공', type: 'LCC', officialUrl: 'https://www.flypeach.com/kr', isMonitored: true, supportsEasyPay: ['신용카드'], appOnlyDiscount: false },
  { code: 'ZG', nameKo: '집에어(ZIPAIR)', type: 'LCC', officialUrl: 'https://www.zipair.net/ko', isMonitored: true, supportsEasyPay: ['신용카드'], appOnlyDiscount: false },
  { code: 'IT', nameKo: '타이거에어 타이완', type: 'LCC', officialUrl: 'https://www.tigerairtw.com/ko', isMonitored: true, supportsEasyPay: ['신용카드'], appOnlyDiscount: false },
  { code: 'YP', nameKo: '에어프레미아', type: 'LCC', officialUrl: 'https://www.airpremia.com/kr/ko', isMonitored: true, supportsEasyPay: ['신용카드', '카카오페이'], appOnlyDiscount: false },
  { code: 'JL', nameKo: '일본항공(JAL)', type: 'FSC', officialUrl: 'https://www.jal.co.jp/kr/ko/', isMonitored: true, supportsEasyPay: ['신용카드'], appOnlyDiscount: false },
  { code: 'NH', nameKo: '전일본공수(ANA)', type: 'FSC', officialUrl: 'https://www.ana.co.jp/ko/kr/', isMonitored: true, supportsEasyPay: ['신용카드'], appOnlyDiscount: false },
  { code: 'CX', nameKo: '캐세이퍼시픽', type: 'FSC', officialUrl: 'https://www.cathaypacific.com/cx/ko_KR.html', isMonitored: true, supportsEasyPay: ['신용카드'], appOnlyDiscount: false },
  { code: 'UO', nameKo: '홍콩익스프레스', type: 'LCC', officialUrl: 'https://www.hkexpress.com/ko', isMonitored: true, supportsEasyPay: ['신용카드'], appOnlyDiscount: false },
  { code: 'CI', nameKo: '중화항공', type: 'FSC', officialUrl: 'https://www.china-airlines.com/kr/ko', isMonitored: true, supportsEasyPay: ['신용카드'], appOnlyDiscount: false },
  { code: 'VN', nameKo: '베트남항공', type: 'FSC', officialUrl: 'https://www.vietnamairlines.com/kr/ko/home', isMonitored: true, supportsEasyPay: ['신용카드'], appOnlyDiscount: false },
  { code: 'PR', nameKo: '필리핀항공', type: 'FSC', officialUrl: 'https://www.philippineairlines.com', isMonitored: true, supportsEasyPay: ['신용카드'], appOnlyDiscount: false },
  { code: 'SQ', nameKo: '싱가포르항공', type: 'FSC', officialUrl: 'https://www.singaporeair.com/ko_KR/kr/home', isMonitored: true, supportsEasyPay: ['신용카드'], appOnlyDiscount: false },
  { code: 'TG', nameKo: '타이항공', type: 'FSC', officialUrl: 'https://www.thaiairways.com/ko_KR/index.page', isMonitored: true, supportsEasyPay: ['신용카드'], appOnlyDiscount: false },
  { code: 'AK', nameKo: '에어아시아', type: 'LCC', officialUrl: 'https://www.airasia.com/ko/kr', isMonitored: true, supportsEasyPay: ['신용카드'], appOnlyDiscount: false },
  { code: 'D7', nameKo: '에어아시아 X', type: 'LCC', officialUrl: 'https://www.airasia.com/ko/kr', isMonitored: true, supportsEasyPay: ['신용카드'], appOnlyDiscount: false },
  { code: 'NX', nameKo: '에어마카오', type: 'FSC', officialUrl: 'https://www.airmacau.com.mo', isMonitored: true, supportsEasyPay: ['신용카드'], appOnlyDiscount: false },
];

export const LEGACY_SEED_PROMOTION_IDS = new Set([
  'promo-lj-jinmarket',
  'promo-rf-cjj',
  'promo-7c-jjim',
  'promo-tw-tway',
  'promo-card-kb-all',
  'promo-card-samsung-kr',
  'promo-card-hyundai-fsc',
  'promo-card-shinhan-jp',
]);

export const LEGACY_SEED_CARD_IDS = new Set([
  'card-kb-wish',
  'card-samsung-id',
  'card-hyundai-m',
]);

export const LEGACY_SEED_WATCHLIST_IDS = new Set([
  'wl-icn-tyo',
  'wl-cjj-osa',
  'wl-cjj-fuk',
  'wl-icn-tpe',
  'wl-icn-osa',
  'wl-cjj-tak',
]);

export const LEGACY_SEED_RADAR_IDS = new Set([
  'radar-seed-cjj-osa-fixed',
  'radar-seed-jp-weekend-cond',
]);

export const SEED_PROMOTIONS: Promotion[] = [];

export const SEED_CARDS: CreditCard[] = [];

export function createInitialBootstrapPayload(): BootstrapPayload {
  const todayKst = getTodayKstDateString();
  const envChatId = process.env.TELEGRAM_CHAT_ID?.trim() ?? '';

  const settings: UserSettings = {
    selectedAirports: ['ICN', 'GMP', 'CJJ', 'PUS'],
    airportDefaultsVersion: 2,
    excludedCountryCodes: [],
    searchWindowDays: 60,
    minDaysUntilDeparture: 10,
    maxTicketPriceKrw: 500000,
    maxOnewayPriceKrw: 250000,
    minDiscountRatePercent: 0,
    watchlistMaxCount: 5,
    defaultTripType: 'roundtrip',
    requireCheckedBaggage: false,
    alertChannels: {
      webBrowser: true,
      email: false,
      emailAddress: '',
      telegram: Boolean(envChatId && /^-?\d+$/.test(envChatId)),
      telegramChatId: /^-?\d+$/.test(envChatId) ? envChatId : '',
      autoAlertGrades: ['S급', 'A급'],
    },
    scanSchedules: {
      fullExplorePerDay: 2,
      watchlistIntervalHours: 2,
      promoChecksPerDay: 2,
    },
  };

  return {
    airports: SEED_AIRPORTS,
    countries: SEED_COUNTRIES,
    cities: SEED_CITIES,
    airlines: SEED_AIRLINES,
    flights: [],
    promotions: [],
    promoNews: [],
    lccMonitorFeeds: [],
    creditCards: [],
    watchlist: [],
    customRadars: [],
    notifications: [],
    searchLogs: [],
    settings,
    feasibilityReport: FEASIBILITY_REPORT,
    integrationStatus: {
      travelpayoutsConfigured: Boolean(process.env.TRAVELPAYOUTS_TOKEN),
      serpapiConfigured: Boolean(process.env.SERPAPI_KEY),
      telegramConfigured: Boolean(process.env.TELEGRAM_BOT_TOKEN && envChatId),
      telegramTokenConfigured: Boolean(process.env.TELEGRAM_BOT_TOKEN),
      emailWebhookConfigured: Boolean(process.env.EMAIL_WEBHOOK_URL),
      activeMode:
        process.env.TRAVELPAYOUTS_TOKEN || process.env.SERPAPI_KEY
          ? 'HYBRID_LIVE'
          : 'TEST_DATA',
      todayKst,
      minDepartureDateKst: addDaysKst(todayKst, 10),
    },
  };
}

