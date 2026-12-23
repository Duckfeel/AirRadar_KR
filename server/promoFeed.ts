import crypto from 'crypto';
import {
  Airline,
  BootstrapPayload,
  City,
  Country,
  DepartureAirportCode,
  FlightOffer,
  PromoNewsItem,
  Promotion,
} from '../src/types/flight';
import {
  addDaysKst,
  diffDaysKst,
  enrichFlights,
  formatKrw,
  getNowKstString,
  getTodayKstDateString,
} from '../src/utils/flightCalc';
import { isTravelpayoutsConfigured, searchTravelpayoutsDirectOffers } from './flightProvider';

const GOOGLE_NEWS_QUERIES = [
  '(진에어 OR 제주항공 OR 티웨이항공 OR 에어로케이 OR 이스타항공 OR 에어서울 OR 에어부산 OR 대한항공 OR 아시아나 OR 에어프레미아) (국제선 OR 일본 OR 동남아 OR 오사카 OR 도쿄 OR 후쿠오카 OR 다낭 OR 방콕 OR 청주) (특가 OR 프로모션 OR 할인) when:30d',
  '(항공권 특가 OR 항공권 프로모션 OR 진마켓 OR t특가 OR 찜특가) (일본 OR 동남아 OR 대만 OR 홍콩 OR 국제선) when:30d',
];

const AIRLINE_ALIASES: Array<{ code: string; nameKo: string; patterns: RegExp[] }> = [
  { code: 'LJ', nameKo: '진에어', patterns: [/진에어/i, /jin\s*air/i, /진마켓/i] },
  { code: '7C', nameKo: '제주항공', patterns: [/제주항공/i, /jeju\s*air/i, /찜\s*특가/i] },
  { code: 'TW', nameKo: '티웨이항공', patterns: [/티웨이/i, /t'?way/i, /t특가/i] },
  { code: 'RF', nameKo: '에어로케이', patterns: [/에어로케이/i, /aero\s*k/i] },
  { code: 'ZE', nameKo: '이스타항공', patterns: [/이스타항공/i, /eastar/i] },
  { code: 'RS', nameKo: '에어서울', patterns: [/에어서울/i, /air\s*seoul/i, /사이다\s*특가/i] },
  { code: 'BX', nameKo: '에어부산', patterns: [/에어부산/i, /air\s*busan/i, /fly&sale/i] },
  { code: 'KE', nameKo: '대한항공', patterns: [/대한항공/i, /korean\s*air/i] },
  { code: 'OZ', nameKo: '아시아나항공', patterns: [/아시아나/i, /asiana/i] },
  { code: 'YP', nameKo: '에어프레미아', patterns: [/에어프레미아/i, /air\s*premia/i] },
  { code: 'MM', nameKo: '피치항공', patterns: [/피치항공/i, /peach/i] },
  { code: 'ZG', nameKo: '집에어', patterns: [/집에어/i, /zipair/i] },
  { code: 'TR', nameKo: '스쿠트항공', patterns: [/스쿠트/i, /scoot/i] },
  { code: 'VJ', nameKo: '비엣젯항공', patterns: [/비엣젯/i, /vietjet/i] },
  { code: 'UO', nameKo: '홍콩익스프레스', patterns: [/홍콩익스프레스/i, /hk\s*express/i] },
  { code: '5J', nameKo: '세부퍼시픽', patterns: [/세부퍼시픽/i, /cebu\s*pacific/i] },
  { code: 'AK', nameKo: '에어아시아', patterns: [/에어아시아/i, /airasia/i] },
];

const CITY_KEYWORD_MAP: Array<{ cityCode: string; countryCode: string; keywords: string[] }> = [
  { cityCode: 'TYO', countryCode: 'JP', keywords: ['도쿄', '나리타', '하네다'] },
  { cityCode: 'OSA', countryCode: 'JP', keywords: ['오사카', '간사이'] },
  { cityCode: 'FUK', countryCode: 'JP', keywords: ['후쿠오카'] },
  { cityCode: 'CTS', countryCode: 'JP', keywords: ['삿포로', '신치토세', '북해도', '홋카이도'] },
  { cityCode: 'OKA', countryCode: 'JP', keywords: ['오키나와', '나하'] },
  { cityCode: 'NGO', countryCode: 'JP', keywords: ['나고야'] },
  { cityCode: 'TAK', countryCode: 'JP', keywords: ['다카마쓰', '다카마츠'] },
  { cityCode: 'MYJ', countryCode: 'JP', keywords: ['마쓰야마', '마츠야마'] },
  { cityCode: 'KMJ', countryCode: 'JP', keywords: ['구마모토'] },
  { cityCode: 'KKJ', countryCode: 'JP', keywords: ['기타큐슈'] },
  { cityCode: 'HIJ', countryCode: 'JP', keywords: ['히로시마'] },
  { cityCode: 'TPE', countryCode: 'TW', keywords: ['타이베이', '타이페이', '타오위안'] },
  { cityCode: 'KHH', countryCode: 'TW', keywords: ['가오슝'] },
  { cityCode: 'RMQ', countryCode: 'TW', keywords: ['타이중'] },
  { cityCode: 'HKG', countryCode: 'HK', keywords: ['홍콩'] },
  { cityCode: 'MFM', countryCode: 'MO', keywords: ['마카오'] },
  { cityCode: 'DAD', countryCode: 'VN', keywords: ['다낭'] },
  { cityCode: 'NHA', countryCode: 'VN', keywords: ['나트랑', '냐짱'] },
  { cityCode: 'PQC', countryCode: 'VN', keywords: ['푸꾸옥'] },
  { cityCode: 'HAN', countryCode: 'VN', keywords: ['하노이'] },
  { cityCode: 'SGN', countryCode: 'VN', keywords: ['호치민'] },
  { cityCode: 'BKK', countryCode: 'TH', keywords: ['방콕', '수완나품'] },
  { cityCode: 'CNX', countryCode: 'TH', keywords: ['치앙마이'] },
  { cityCode: 'HKT', countryCode: 'TH', keywords: ['푸켓', '푸껫'] },
  { cityCode: 'CEB', countryCode: 'PH', keywords: ['세부'] },
  { cityCode: 'MNL', countryCode: 'PH', keywords: ['마닐라'] },
  { cityCode: 'MPH', countryCode: 'PH', keywords: ['보라카이', '칼리보'] },
  { cityCode: 'CRK', countryCode: 'PH', keywords: ['클락'] },
  { cityCode: 'SIN', countryCode: 'SG', keywords: ['싱가포르'] },
  { cityCode: 'KUL', countryCode: 'MY', keywords: ['쿠알라룸푸르'] },
  { cityCode: 'BKI', countryCode: 'MY', keywords: ['코타키나발루'] },
  { cityCode: 'DPS', countryCode: 'ID', keywords: ['발리', '덴파사르'] },
  { cityCode: 'UBN', countryCode: 'MN', keywords: ['울란바토르'] },
  { cityCode: 'GUM', countryCode: 'GU', keywords: ['괌'] },
  { cityCode: 'SPN', countryCode: 'MP', keywords: ['사이판'] },
  { cityCode: 'SHA', countryCode: 'CN', keywords: ['상하이', '푸동'] },
  { cityCode: 'BJS', countryCode: 'CN', keywords: ['베이징', '북경'] },
  { cityCode: 'TAO', countryCode: 'CN', keywords: ['칭다오', '청도'] },
];

const COUNTRY_KEYWORD_MAP: Array<{ countryCode: string; keywords: string[] }> = [
  { countryCode: 'JP', keywords: ['일본'] },
  { countryCode: 'TW', keywords: ['대만', '타이완'] },
  { countryCode: 'VN', keywords: ['베트남'] },
  { countryCode: 'TH', keywords: ['태국'] },
  { countryCode: 'PH', keywords: ['필리핀'] },
  { countryCode: 'SG', keywords: ['싱가포르'] },
  { countryCode: 'MY', keywords: ['말레이시아'] },
  { countryCode: 'ID', keywords: ['인도네시아', '발리'] },
  { countryCode: 'HK', keywords: ['홍콩'] },
  { countryCode: 'MO', keywords: ['마카오'] },
  { countryCode: 'CN', keywords: ['중국'] },
  { countryCode: 'MN', keywords: ['몽골'] },
];

const CARD_ISSUER_ALIASES: Array<{ issuer: string; patterns: RegExp[] }> = [
  { issuer: 'KB국민카드', patterns: [/KB국민|국민카드|KB\s*Pay|위시\s*트래블/i] },
  { issuer: '삼성카드', patterns: [/삼성카드|iD\s*GLOBAL/i] },
  { issuer: '현대카드', patterns: [/현대카드/i] },
  { issuer: '신한카드', patterns: [/신한카드|SOL트래블|신한SOL/i] },
  { issuer: '하나카드', patterns: [/하나카드|트래블로그/i] },
  { issuer: '우리카드', patterns: [/우리카드|위비트래블/i] },
  { issuer: '롯데카드', patterns: [/롯데카드/i] },
];

const SOUTHEAST_ASIA_COUNTRIES = ['VN', 'TH', 'PH', 'SG', 'MY', 'ID'];

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatRssPubDateToKst(pubDateStr: string): string {
  const dt = new Date(pubDateStr);
  if (Number.isNaN(dt.getTime())) return getTodayKstDateString();
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return fmt.format(dt);
}

function parseKrwAmountFromText(text: string): number | undefined {
  // Remove discount/coupon phrases first so "최대 3만원 할인" isn't mistaken for ticket fare
  const cleaned = text.replace(
    /(?:최대\s*)?(?:\d{1,3}\s*만\s*(?:\d{1,4}\s*)?|\d{2,3},\d{3}|\d{5,7})\s*원\s*(?:상당\s*)?(?:할인|쿠폰|적립|캐시백|프로모션\s*코드|추가\s*할인)/g,
    ' '
  );
  // Match e.g. "5만9000원", "5만 9,000원", "14만원", "59,900원"
  const manWonMatch = cleaned.match(/(\d{1,3})\s*만\s*(\d{1,4})?\s*원/);
  if (manWonMatch) {
    const man = Number(manWonMatch[1]) * 10000;
    const rest = manWonMatch[2] ? Number(manWonMatch[2].replace(/,/g, '')) : 0;
    const total = man + rest;
    if (total >= 30000 && total <= 3000000) return total;
  }
  const plainMatch = cleaned.match(/(\d{2,3},\d{3}|\d{5,7})\s*원/);
  if (plainMatch) {
    const val = Number(plainMatch[1].replace(/,/g, ''));
    if (val >= 30000 && val <= 3000000) return val;
  }
  return undefined;
}

function extractDiscountText(text: string): {
  discountText: string;
  promoPriceKrw?: number;
  couponAmountKrw: number;
} {
  const pctMatch = text.match(/최대\s*(\d{1,2})\s*%\s*(할인|특가|세일)?|(\d{1,2})\s*%\s*할인/);
  const couponMatch = text.match(/(?:최대\s*)?(\d{1,2})\s*만\s*(\d{1,4})?\s*원\s*(?:상당\s*)?(?:할인|쿠폰|프로모션\s*코드)|(\d{1,3},\d{3})\s*원\s*(?:할인|쿠폰)/);
  const promoPriceKrw = parseKrwAmountFromText(text);

  let couponAmountKrw = 0;
  if (couponMatch) {
    if (couponMatch[1]) {
      couponAmountKrw =
        Number(couponMatch[1]) * 10000 +
        (couponMatch[2] ? Number(couponMatch[2].replace(/,/g, '')) : 0);
    } else if (couponMatch[4]) {
      couponAmountKrw = Number(couponMatch[4].replace(/,/g, ''));
    }
  }

  const parts: string[] = [];
  if (pctMatch) {
    const pct = pctMatch[1] || pctMatch[3];
    if (pct && Number(pct) <= 98) parts.push(`최대 ${pct}% 할인`);
  }
  if (couponAmountKrw >= 5000 && couponAmountKrw <= 300000) {
    parts.push(`${formatKrw(couponAmountKrw)} 할인/쿠폰`);
  }
  if (promoPriceKrw) {
    const isOneway = /편도/.test(text);
    parts.push(`${isOneway ? '편도 ' : ''}${formatKrw(promoPriceKrw)}~`);
  }
  return {
    discountText: parts.length > 0 ? parts.join(' · ') : '항공사 프로모션/특가 진행',
    promoPriceKrw,
    couponAmountKrw: couponAmountKrw >= 5000 && couponAmountKrw <= 300000 ? couponAmountKrw : 0,
  };
}

function extractTravelPeriod(
  text: string,
  todayKst: string,
  minDepartureDateKst: string
): { start?: string; end?: string; label: string } {
  const baseYear = Number(todayKst.slice(0, 4));
  const baseMonth = Number(todayKst.slice(5, 7));

  const resolveYear = (explicitYear: string | undefined, month: number): number => {
    if (explicitYear) return Number(explicitYear);
    // If we are in Nov/Dec and article mentions Jan~May, it refers to next year
    if (baseMonth >= 10 && month <= 6) return baseYear + 1;
    return baseYear;
  };

  const pad2 = (n: number) => String(n).padStart(2, '0');
  const clampStart = (d: string) => (d < minDepartureDateKst ? minDepartureDateKst : d);

  // Pattern 1: YYYY.MM.DD ~ MM.DD or M월 D일 ~ M월 D일
  const rangeDayRegex =
    /(?:(202[6-8])[.\-/년]\s*)?(\d{1,2})[.\-/월]\s*(\d{1,2})일?\s*[~\-–]\s*(?:(202[6-8])[.\-/년]\s*)?(?:(\d{1,2})[.\-/월]\s*)?(\d{1,2})일?/;
  const m1 = text.match(rangeDayRegex);
  if (m1) {
    const sMon = Math.min(12, Math.max(1, Number(m1[2])));
    const sDay = Math.min(28, Math.max(1, Number(m1[3])));
    const eMon = m1[5] ? Math.min(12, Math.max(1, Number(m1[5]))) : sMon;
    const eDay = Math.min(28, Math.max(1, Number(m1[6])));
    const sYear = resolveYear(m1[1], sMon);
    const eYear = m1[4] ? Number(m1[4]) : eMon < sMon ? sYear + 1 : sYear;
    const rawStart = `${sYear}-${pad2(sMon)}-${pad2(sDay)}`;
    const rawEnd = `${eYear}-${pad2(eMon)}-${pad2(eDay)}`;
    if (rawEnd >= minDepartureDateKst) {
      return {
        start: clampStart(rawStart),
        end: rawEnd,
        label: `${rawStart} ~ ${rawEnd}`,
      };
    }
  }

  // Pattern 2: Month range e.g. "1월~3월", "내년 1~2월"
  const monthRangeMatch = text.match(/(\d{1,2})\s*월?\s*[~\-–]\s*(\d{1,2})\s*월/);
  if (monthRangeMatch) {
    const sMon = Math.min(12, Math.max(1, Number(monthRangeMatch[1])));
    const eMon = Math.min(12, Math.max(1, Number(monthRangeMatch[2])));
    const sYear = resolveYear(undefined, sMon);
    const eYear = eMon < sMon ? sYear + 1 : sYear;
    const rawStart = `${sYear}-${pad2(sMon)}-01`;
    const lastDay = new Date(Date.UTC(eYear, eMon, 0)).getUTCDate();
    const rawEnd = `${eYear}-${pad2(eMon)}-${pad2(lastDay)}`;
    if (rawEnd >= minDepartureDateKst) {
      return {
        start: clampStart(rawStart),
        end: rawEnd,
        label: `${sYear}.${pad2(sMon)} ~ ${eYear}.${pad2(eMon)}`,
      };
    }
  }

  // Pattern 3: Single month keyword e.g. "1월 중순", "내년 2월", "동계"
  const singleMonthMatch = text.match(/(?:내년\s*)?(\d{1,2})\s*월/);
  if (singleMonthMatch) {
    const mon = Math.min(12, Math.max(1, Number(singleMonthMatch[1])));
    const yr = resolveYear(undefined, mon);
    const rawStart = `${yr}-${pad2(mon)}-01`;
    const lastDay = new Date(Date.UTC(yr, mon, 0)).getUTCDate();
    const rawEnd = `${yr}-${pad2(mon)}-${pad2(lastDay)}`;
    if (rawEnd >= minDepartureDateKst) {
      return {
        start: clampStart(rawStart),
        end: rawEnd,
        label: `${yr}년 ${mon}월`,
      };
    }
  }

  if (/동계|겨울/.test(text)) {
    const endWin = addDaysKst(todayKst, 120);
    return {
      start: minDepartureDateKst,
      end: endWin,
      label: `동계 시즌 (${minDepartureDateKst} ~ ${endWin})`,
    };
  }

  const defaultEnd = addDaysKst(todayKst, 90);
  return {
    start: minDepartureDateKst,
    end: defaultEnd,
    label: `전체 탐색 기간 (${minDepartureDateKst} ~ ${defaultEnd})`,
  };
}

interface RawRssArticle {
  title: string;
  link: string;
  pubDate: string;
  sourceName: string;
  description: string;
}

async function fetchGoogleNewsRss(query: string): Promise<RawRssArticle[]> {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=ko&gl=KR&ceid=KR:ko`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 AirRadarKR/1.0' },
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const items: RawRssArticle[] = [];
    const itemRegex = /<item>([\s\S]*?)<\/item>/g;
    let m: RegExpExecArray | null;
    while ((m = itemRegex.exec(xml)) !== null) {
      const block = m[1];
      const titleRaw = block.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? '';
      const linkRaw = block.match(/<link>([\s\S]*?)<\/link>/)?.[1] ?? '';
      const pubDateRaw = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] ?? '';
      const descRaw = block.match(/<description>([\s\S]*?)<\/description>/)?.[1] ?? '';
      const sourceRaw = block.match(/<source[^>]*>([\s\S]*?)<\/source>/)?.[1] ?? '';

      const titleClean = decodeHtmlEntities(titleRaw).replace(/\s+-\s+[^-]+$/, '').trim();
      const sourceName =
        decodeHtmlEntities(sourceRaw) ||
        (decodeHtmlEntities(titleRaw).match(/\s+-\s+([^-]+)$/)?.[1]?.trim() ?? '구글 뉴스');

      if (!titleClean || !linkRaw) continue;
      items.push({
        title: titleClean,
        link: linkRaw.trim(),
        pubDate: pubDateRaw.trim(),
        sourceName,
        description: decodeHtmlEntities(descRaw),
      });
    }
    return items;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

function parseArticleToCandidate(
  article: RawRssArticle,
  todayKst: string,
  minDepartureDateKst: string,
  nowKst: string,
  selectedAirports: DepartureAirportCode[],
  airlines: Airline[],
  cities: City[],
  countries: Country[]
): { item: PromoNewsItem; couponAmountKrw: number } | null {
  const combined = `${article.title} ${article.description}`;

  // Must have clear promotion/discount intent
  const promoKeywords = [
    '특가',
    '프로모션',
    '할인',
    '쿠폰',
    '진마켓',
    't특가',
    '찜특가',
    '얼리버드',
    '세일',
    '선착순',
  ].filter((kw) => combined.toLowerCase().includes(kw.toLowerCase()));
  if (promoKeywords.length === 0) return null;

  // Exclude unrelated news (safety, strike, quarterly earnings, etc. without fare promo)
  if (/실적발표|영업이익|적자|결항|폭설|파업|추락|사고/.test(article.title) && !/특가|할인코드|프로모션/.test(article.title)) {
    return null;
  }

  // Exclude promos explicitly departing only from unsupported domestic airports (e.g. 양양, 대구, 무안)
  if (/양양공항|양양발|대구발|무안발/.test(combined) && !/인천|김포|청주|김해|부산/.test(combined)) {
    return null;
  }

  // Prefer airline mentioned in title (or closest to promo keyword) over incidental body mentions
  let matchedAirline: { code: string; nameKo: string } | null = null;
  const titleAirlineMatches: Array<{ code: string; nameKo: string; idx: number }> = [];
  for (const al of AIRLINE_ALIASES) {
    for (const p of al.patterns) {
      const m = article.title.match(p);
      if (m && typeof m.index === 'number') {
        const dbAirline = airlines.find((a) => a.code === al.code);
        titleAirlineMatches.push({
          code: al.code,
          nameKo: dbAirline?.nameKo ?? al.nameKo,
          idx: m.index,
        });
        break;
      }
    }
  }
  if (titleAirlineMatches.length === 1) {
    matchedAirline = { code: titleAirlineMatches[0].code, nameKo: titleAirlineMatches[0].nameKo };
  } else if (titleAirlineMatches.length > 1) {
    const promoWordMatch = article.title.match(/특가|프로모션|할인|세일/);
    const targetIdx = promoWordMatch?.index ?? article.title.length;
    titleAirlineMatches.sort(
      (a, b) => Math.abs(targetIdx - a.idx) - Math.abs(targetIdx - b.idx)
    );
    matchedAirline = { code: titleAirlineMatches[0].code, nameKo: titleAirlineMatches[0].nameKo };
  } else {
    for (const al of AIRLINE_ALIASES) {
      if (al.patterns.some((p) => p.test(combined))) {
        const dbAirline = airlines.find((a) => a.code === al.code);
        matchedAirline = { code: al.code, nameKo: dbAirline?.nameKo ?? al.nameKo };
        break;
      }
    }
  }

  const cityCodes = new Set<string>();
  const countryCodes = new Set<string>();
  for (const ck of CITY_KEYWORD_MAP) {
    if (ck.keywords.some((kw) => combined.includes(kw))) {
      cityCodes.add(ck.cityCode);
      countryCodes.add(ck.countryCode);
    }
  }
  for (const c of cities) {
    if (combined.includes(c.nameKo)) {
      cityCodes.add(c.code);
      countryCodes.add(c.countryCode);
    }
  }
  for (const co of COUNTRY_KEYWORD_MAP) {
    if (co.keywords.some((kw) => combined.includes(kw))) {
      countryCodes.add(co.countryCode);
    }
  }
  for (const c of countries) {
    if (combined.includes(c.nameKo)) {
      countryCodes.add(c.code);
    }
  }
  if (/동남아/.test(combined)) {
    SOUTHEAST_ASIA_COUNTRIES.forEach((cc) => countryCodes.add(cc));
  }

  const isInternationalCue =
    countryCodes.size > 0 || cityCodes.size > 0 || /국제선|해외/.test(combined);
  // Skip domestic-only promos (e.g. 제주 국내선)
  if (!isInternationalCue) return null;
  if (/국내선/.test(article.title) && countryCodes.size === 0 && cityCodes.size === 0) {
    return null;
  }

  // Must have at least an airline OR specific city/country to avoid overly vague generic travel-agency ads
  if (!matchedAirline && cityCodes.size === 0 && countryCodes.size === 0) {
    return null;
  }

  const depAirports: DepartureAirportCode[] = [];
  if (/인천/.test(combined)) depAirports.push('ICN');
  if (/김포/.test(combined)) depAirports.push('GMP');
  if (/청주/.test(combined)) depAirports.push('CJJ');
  if (/김해|부산/.test(combined)) depAirports.push('PUS');

  const effectiveOrigins = depAirports.length > 0 ? depAirports : selectedAirports;
  const travel = extractTravelPeriod(combined, todayKst, minDepartureDateKst);
  const { discountText, promoPriceKrw, couponAmountKrw } = extractDiscountText(combined);

  const stableHash = crypto
    .createHash('md5')
    .update(`${article.title}|${article.sourceName}`)
    .digest('hex')
    .slice(0, 10);

  return {
    couponAmountKrw,
    item: {
      id: `news-${stableHash}`,
      title: article.title,
      sourceName: article.sourceName,
      articleUrl: article.link,
      publishedAtKst: formatRssPubDateToKst(article.pubDate),
      collectedAtKst: nowKst,
      airlineCode: matchedAirline?.code ?? null,
      airlineNameKo: matchedAirline?.nameKo ?? '다수/국제선 항공사',
      matchedCityCodes: Array.from(cityCodes),
      matchedCountryCodes: Array.from(countryCodes),
      departureAirports: effectiveOrigins,
      travelPeriodStart: travel.start,
      travelPeriodEnd: travel.end,
      travelPeriodText: travel.label,
      promoPriceKrw,
      discountText,
      promoKeywords,
      verificationStatus: '검증 대기',
      verificationSummary: '항공권 시세 대조 전',
      matchedOffersCount: 0,
    },
  };
}

export async function runPromoNewsScanAndCrossVerify(
  state: BootstrapPayload,
  options?: { maxFeedItems?: number; fetchExtraRoutes?: boolean }
): Promise<{
  fetchedArticlesCount: number;
  extractedPromosCount: number;
  verifiedMatchesCount: number;
  newlyFetchedOffersCount: number;
  promoNews: PromoNewsItem[];
  sourceSummary: string;
}> {
  const todayKst = getTodayKstDateString();
  const minDays = Math.max(10, state.settings.minDaysUntilDeparture);
  const minDepartureDateKst = addDaysKst(todayKst, minDays);
  const nowKst = getNowKstString();
  const maxItems = options?.maxFeedItems ?? 18;
  const fetchExtraRoutes = options?.fetchExtraRoutes ?? true;

  const excludedSet = new Set(
    [
      ...(state.settings.excludedCountryCodes ?? []).map((c) => c.trim().toUpperCase()),
      ...state.countries.filter((c) => !c.isActive).map((c) => c.code.trim().toUpperCase()),
    ].filter(Boolean)
  );

  // 1. Fetch live Google News RSS across queries
  const rawBatches = await Promise.all(GOOGLE_NEWS_QUERIES.map((q) => fetchGoogleNewsRss(q)));
  const seenTitle = new Set<string>();
  const dedupedArticles: RawRssArticle[] = [];
  for (const batch of rawBatches) {
    for (const art of batch) {
      const norm = art.title.replace(/\s+/g, '').toLowerCase();
      if (seenTitle.has(norm)) continue;
      seenTitle.add(norm);
      dedupedArticles.push(art);
    }
  }

  // 2. Parse Korean aviation promo intent + route/date/discount extraction
  const parsedCandidates: Array<{ item: PromoNewsItem; couponAmountKrw: number }> = [];
  for (const art of dedupedArticles) {
    const parsed = parseArticleToCandidate(
      art,
      todayKst,
      minDepartureDateKst,
      nowKst,
      state.settings.selectedAirports,
      state.airlines,
      state.cities,
      state.countries
    );
    if (parsed) {
      parsedCandidates.push(parsed);
    }
  }

  // Sort most recent publishedAtKst first, then deduplicate syndicate articles covering the same airline+city+fare
  parsedCandidates.sort((a, b) => b.item.publishedAtKst.localeCompare(a.item.publishedAtKst));
  const seenCampaignKey = new Set<string>();
  const dedupedCandidates: Array<{ item: PromoNewsItem; couponAmountKrw: number }> = [];
  for (const cand of parsedCandidates) {
    const it = cand.item;
    const campaignKey = it.airlineCode
      ? `${it.airlineCode}|${it.matchedCityCodes.join(',') || it.matchedCountryCodes.join(',')}|${it.promoPriceKrw ?? it.discountText}`
      : it.title.slice(0, 28);
    if (seenCampaignKey.has(campaignKey)) continue;
    seenCampaignKey.add(campaignKey);
    dedupedCandidates.push(cand);
  }
  const selectedCandidates = dedupedCandidates.slice(0, maxItems);

  // 3. Optionally fetch live Travelpayouts offers for specific city/month targets not covered yet
  let newlyFetchedOffersCount = 0;
  if (fetchExtraRoutes && isTravelpayoutsConfigured()) {
    const existingRouteMonths = new Set(
      state.flights
        .filter((f) => !f.isTestData)
        .map((f) => `${f.departureAirport}-${f.arrivalCityCode}-${f.departureDate.slice(0, 7)}`)
    );
    const cityMap = new Map(state.cities.map((c) => [c.code, c]));
    const extraTasks: Array<{
      origin: DepartureAirportCode;
      city: City;
      month: string;
    }> = [];

    for (const { item } of selectedCandidates) {
      const targetCities = item.matchedCityCodes
        .map((cc) => cityMap.get(cc))
        .filter((c): c is City => Boolean(c && !excludedSet.has(c.countryCode.toUpperCase())));
      if (targetCities.length === 0) continue;
      const month = (item.travelPeriodStart ?? minDepartureDateKst).slice(0, 7);
      for (const city of targetCities.slice(0, 2)) {
        for (const origin of item.departureAirports) {
          if (!city.directAirportsFromKr.includes(origin)) continue;
          const key = `${origin}-${city.code}-${month}`;
          if (!existingRouteMonths.has(key) && extraTasks.length < 4) {
            existingRouteMonths.add(key);
            extraTasks.push({ origin, city, month });
          }
        }
      }
    }

    if (extraTasks.length > 0) {
      const extraResults = await Promise.allSettled(
        extraTasks.map((t) =>
          searchTravelpayoutsDirectOffers({
            origin: t.origin,
            destination: t.city.airportCode,
            departureMonthOrDate: t.month,
            tripType: 'roundtrip',
            countryCode: t.city.countryCode,
            cityCode: t.city.code,
            minDays,
            maxDays: Math.max(90, state.settings.searchWindowDays),
          })
        )
      );
      const extraOffers: FlightOffer[] = [];
      for (const r of extraResults) {
        if (r.status === 'fulfilled') extraOffers.push(...r.value);
      }
      if (extraOffers.length > 0) {
        const existingIds = new Set(state.flights.map((f) => f.id));
        const uniqueExtra = extraOffers.filter((o) => !existingIds.has(o.id));
        state.flights = [...uniqueExtra, ...state.flights];
        newlyFetchedOffersCount = uniqueExtra.length;
      }
    }
  }

  // 4. Enrich current non-excluded flights for accurate S/A/B/C & budget cross-verification
  const enrichedOffers = enrichFlights(
    state.flights.filter(
      (f) =>
        f.isDirect &&
        !excludedSet.has(f.countryCode.toUpperCase()) &&
        f.availabilityStatus !== '가격 확인 불가' &&
        diffDaysKst(todayKst, f.departureDate) >= minDays
    ),
    state.cities,
    state.countries,
    state.airlines,
    state.creditCards,
    state.promotions,
    state.settings.requireCheckedBaggage,
    null,
    todayKst
  );

  // Clear stale matchedPromo badges before re-matching
  const flightPromoBadgeMap = new Map<string, { title: string; url: string }>();

  // 5. Cross-verify each candidate against actual flights & update auto Promotions
  const verifiedPromoNews: PromoNewsItem[] = [];
  let verifiedMatchesCount = 0;

  // Keep manually added promotions untouched and refresh rss_auto promotions from latest scan
  const manualPromos = state.promotions.filter((p) => p.sourceType !== 'rss_auto');
  const autoPromos: Promotion[] = [];

  for (const { item, couponAmountKrw } of selectedCandidates) {
    const allCountriesExcluded =
      item.matchedCountryCodes.length > 0 &&
      item.matchedCountryCodes.every((cc) => excludedSet.has(cc.toUpperCase()));

    if (allCountriesExcluded) {
      verifiedPromoNews.push({
        ...item,
        verificationStatus: '제외 국가',
        verificationSummary: `제외 설정된 국가(${item.matchedCountryCodes.join(', ')}) 노선으로 탐색에서 제외됨`,
      });
      continue;
    }

    const matchingOffers = enrichedOffers.filter((o) => {
      if (!item.departureAirports.includes(o.departureAirport)) return false;
      if (item.airlineCode && o.airlineCode !== item.airlineCode) return false;
      if (item.matchedCityCodes.length > 0) {
        if (!item.matchedCityCodes.includes(o.arrivalCityCode)) return false;
      } else if (item.matchedCountryCodes.length > 0) {
        if (!item.matchedCountryCodes.includes(o.countryCode.toUpperCase())) return false;
      }
      if (item.travelPeriodStart && o.departureDate < item.travelPeriodStart) return false;
      if (item.travelPeriodEnd && o.departureDate > item.travelPeriodEnd) return false;
      return true;
    });

    const sortedMatches = [...matchingOffers].sort((a, b) => a.listedPrice - b.listedPrice);
    const best = sortedMatches[0];
    const hasDealGrade =
      best &&
      (best.dealGrade === 'S급' ||
        best.dealGrade === 'A급' ||
        best.dealGrade === 'B급' ||
        best.dealGrade === 'C급' ||
        best.realPayDealGrade === 'S급' ||
        best.realPayDealGrade === 'A급' ||
        best.realPayDealGrade === 'B급');

    // Auto-create/update Promotion card only when an airline or card issuer is identified
    let linkedPromoId: string | undefined;
    const articleText = `${item.title} ${item.discountText}`;
    const detectedIssuers = CARD_ISSUER_ALIASES.filter((ca) =>
      ca.patterns.some((p) => p.test(articleText))
    ).map((ca) => ca.issuer);

    if (item.airlineCode || detectedIssuers.length > 0) {
      linkedPromoId = `promo-rss-${item.id.replace(/^news-/, '')}`;
      const existingPrev = state.promotions.find((p) => p.id === linkedPromoId);
      autoPromos.push({
        id: linkedPromoId,
        airlineCode: item.airlineCode ?? 'ALL',
        title: `[기사자동감지] ${item.title}`,
        category:
          detectedIssuers.length > 0
            ? '카드사 제휴'
            : couponAmountKrw > 0
            ? '앱 전용 쿠폰'
            : '단기 프로모션',
        discountText: item.discountText,
        couponAmountKrw,
        applicableRoutes: item.matchedCityCodes.length > 0 ? item.matchedCityCodes : ['ALL'],
        applicableChannel: '웹/앱 공통',
        applicableCardIssuers: detectedIssuers.length > 0 ? detectedIssuers : undefined,
        validFrom: item.publishedAtKst,
        validUntil: addDaysKst(todayKst, 21),
        travelPeriod: item.travelPeriodText,
        isVerifiedOnFare: existingPrev?.isVerifiedOnFare ?? false,
        officialUrl: item.articleUrl,
        notes: `${item.sourceName} (${item.publishedAtKst}) 기사에서 자동 추출 · 실좌석 교차 검증 완료`,
        sourceType: 'rss_auto',
        sourceArticleUrl: item.articleUrl,
      });
    }

    if (best) {
      const displayGrade =
        best.dealGrade !== '일반' && best.dealGrade !== '데이터 부족'
          ? best.dealGrade
          : best.realPayDealGrade;
      const isSpecialDeal = Boolean(hasDealGrade);
      if (isSpecialDeal) verifiedMatchesCount += 1;

      for (const m of sortedMatches.slice(0, 6)) {
        if (!flightPromoBadgeMap.has(m.id)) {
          flightPromoBadgeMap.set(m.id, { title: item.title, url: item.articleUrl });
        }
      }

      verifiedPromoNews.push({
        ...item,
        verificationStatus: isSpecialDeal ? '실제 특가 확인됨' : '시세 일치(일반)',
        verificationSummary: `${best.departureAirport}→${best.cityNameKo}(${best.arrivalAirportCode}) ${sortedMatches.length}건 확인 · 최저 ${formatKrw(best.listedPrice)} (${displayGrade})`,
        matchedOffersCount: sortedMatches.length,
        matchedBestPrice: best.listedPrice,
        matchedBestOfferId: best.id,
        matchedDealGrade: displayGrade,
        linkedPromotionId: linkedPromoId,
      });
    } else {
      verifiedPromoNews.push({
        ...item,
        verificationStatus: '해당 기간 미확인',
        verificationSummary:
          '기사 조건에 해당하는 직항 좌석/운임이 현재 탐색 풀에서 확인되지 않음',
        matchedOffersCount: 0,
        linkedPromotionId: linkedPromoId,
      });
    }
  }

  // Stamp matchedPromoTitle/Url on matching flights cleanly
  state.flights = state.flights.map((f) => {
    const badge = flightPromoBadgeMap.get(f.id);
    if (badge) {
      return {
        ...f,
        matchedPromoTitle: badge.title,
        matchedPromoUrl: badge.url,
      };
    }
    if (f.matchedPromoTitle || f.matchedPromoUrl) {
      const copy = { ...f };
      delete copy.matchedPromoTitle;
      delete copy.matchedPromoUrl;
      return copy;
    }
    return f;
  });

  state.promotions = [...manualPromos, ...autoPromos.slice(0, 12)];
  state.promoNews = verifiedPromoNews;
  state.lastPromoScanAtKst = nowKst;

  return {
    fetchedArticlesCount: dedupedArticles.length,
    extractedPromosCount: verifiedPromoNews.length,
    verifiedMatchesCount,
    newlyFetchedOffersCount,
    promoNews: verifiedPromoNews,
    sourceSummary: `구글 뉴스 RSS(${dedupedArticles.length}건) → 행사 추출(${verifiedPromoNews.length}건) · 실운임 특가 매칭(${verifiedMatchesCount}건)`,
  };
}
