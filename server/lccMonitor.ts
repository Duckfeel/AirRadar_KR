import {
  BootstrapPayload,
  DepartureAirportCode,
  LccMonitorStatus,
  LccPromoFeedItem,
} from '../src/types/flight';
import {
  diffDaysKst,
  getNowKstString,
  getTodayKstDateString,
} from '../src/utils/flightCalc';

interface LccTargetSpec {
  airlineCode: string;
  airlineNameKo: string;
  hubAirports: DepartureAirportCode[];
  promoPageUrl: string;
  rssQuery: string;
}

const LCC_TARGETS: LccTargetSpec[] = [
  {
    airlineCode: 'RF',
    airlineNameKo: '에어로케이',
    hubAirports: ['CJJ', 'ICN'],
    promoPageUrl: 'https://www.aerok.com/',
    rssQuery: '"에어로케이" (특가 OR 프로모션 OR 할인 OR 청주 OR 오사카 OR 도쿄) when:21d',
  },
  {
    airlineCode: '7C',
    airlineNameKo: '제주항공',
    hubAirports: ['ICN', 'GMP', 'PUS'],
    promoPageUrl: 'https://www.jejuair.net/ko/event/event.do',
    rssQuery: '"제주항공" (찜특가 OR 특가 OR 프로모션 OR 국제선 할인) when:21d',
  },
  {
    airlineCode: 'TW',
    airlineNameKo: '티웨이항공',
    hubAirports: ['ICN', 'GMP', 'CJJ', 'PUS'],
    promoPageUrl: 'https://www.twayair.com/app/promotion/event/being',
    rssQuery: '"티웨이항공" (t특가 OR 얼리버드 OR 프로모션 OR 국제선 특가) when:21d',
  },
  {
    airlineCode: 'LJ',
    airlineNameKo: '진에어',
    hubAirports: ['ICN', 'GMP', 'PUS'],
    promoPageUrl: 'https://www.jinair.com/promotion/index',
    rssQuery: '"진에어" (진마켓 OR 특가 OR 프로모션 OR 국제선 할인) when:21d',
  },
  {
    airlineCode: 'ZE',
    airlineNameKo: '이스타항공',
    hubAirports: ['ICN', 'GMP', 'CJJ', 'PUS'],
    promoPageUrl: 'https://www.eastarjet.com/newstar/PGWIE00001',
    rssQuery: '"이스타항공" (특가 OR 프로모션 OR 얼리버드 OR 국제선) when:21d',
  },
  {
    airlineCode: 'RS',
    airlineNameKo: '에어서울',
    hubAirports: ['ICN'],
    promoPageUrl: 'https://flyairseoul.com/CW/ko/eventView.do',
    rssQuery: '"에어서울" (사이다특가 OR 특가 OR 프로모션 OR 국제선) when:21d',
  },
  {
    airlineCode: 'BX',
    airlineNameKo: '에어부산',
    hubAirports: ['ICN', 'GMP', 'PUS'],
    promoPageUrl: 'https://www.airbusan.com/content/individual/promotion/',
    rssQuery: '"에어부산" (특가 OR 프로모션 OR FLY&SALE OR 국제선) when:21d',
  },
];

const BOILERPLATE_RE =
  /^(?:항공권\s*예매|서비스\s*안내|온라인\s*면세점|온라인면세점|진행\s*이벤트|종료\s*이벤트|홈으로\s*이동|로그인|회원가입|마이페이지|고객센터|공지사항|더보기|바로가기|전체\s*메뉴|닫기|이전|다음|이벤트|프로모션|새로워진|AIR\s*SEOUL|제주항공|진에어|티웨이|에어로케이|이스타항공|에어부산)/i;

const PROMO_SIGNAL_RE =
  /특가|할인|프로모션|얼리버드|쿠폰|혜택|포인트|결제|출발|취항|노선|일본|오사카|도쿄|후쿠오카|동남아|다낭|방콕|대만|타이베이|세일|만원|%|원~/i;

const CITY_MENTION_MAP: Array<{ code: string; patterns: RegExp[] }> = [
  { code: 'OSA', patterns: [/오사카|간사이/i] },
  { code: 'TYO', patterns: [/도쿄|나리타|하네다/i] },
  { code: 'FUK', patterns: [/후쿠오카/i] },
  { code: 'CTS', patterns: [/삿포로|홋카이도|북해도/i] },
  { code: 'OKA', patterns: [/오키나와/i] },
  { code: 'TAK', patterns: [/다카마쓰|다카마츠/i] },
  { code: 'MYJ', patterns: [/마쓰야마|마츠야마/i] },
  { code: 'TPE', patterns: [/타이베이|타이페이|대만/i] },
  { code: 'DAD', patterns: [/다낭/i] },
  { code: 'NHA', patterns: [/나트랑|냐짱/i] },
  { code: 'BKK', patterns: [/방콕/i] },
  { code: 'HKG', patterns: [/홍콩/i] },
  { code: 'CRK', patterns: [/클락/i] },
];

function decodeHtml(str: string): string {
  return str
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

function extractPromoTitlesFromHtml(html: string): string[] {
  const candidates: string[] = [];
  const patterns = [
    /(?:alt|title)=["']([^"']{6,90})["']/gi,
    /<(?:h[1-4]|strong|p|span|a)[^>]*class=["'][^"']*(?:tit|title|subj|subject|name|event|promo|banner)[^"']*["'][^>]*>([\s\S]{4,140}?)<\/(?:h[1-4]|strong|p|span|a)>/gi,
  ];

  for (const regex of patterns) {
    for (const match of html.matchAll(regex)) {
      const text = decodeHtml(match[1] ?? '');
      if (text.length < 6 || text.length > 90) continue;
      if (!/[가-힣]/.test(text)) continue;
      if (BOILERPLATE_RE.test(text)) continue;
      if (!PROMO_SIGNAL_RE.test(text)) continue;
      candidates.push(text);
    }
  }

  return Array.from(new Set(candidates)).slice(0, 5);
}

async function fetchTargetedRssTitles(query: string): Promise<string[]> {
  try {
    const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=ko&gl=KR&ceid=KR:ko`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(4500),
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; AirRadarKR/1.0)',
        Accept: 'application/rss+xml, application/xml, text/xml',
      },
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const titles: string[] = [];
    for (const match of xml.matchAll(/<item>[\s\S]*?<title>([\s\S]*?)<\/title>[\s\S]*?<\/item>/gi)) {
      const rawTitle = decodeHtml(match[1] ?? '').replace(/\s*-\s*[^-]+$/, '').trim();
      if (rawTitle.length >= 8 && PROMO_SIGNAL_RE.test(rawTitle)) {
        titles.push(rawTitle);
      }
      if (titles.length >= 3) break;
    }
    return Array.from(new Set(titles));
  } catch {
    return [];
  }
}

async function probeSingleLcc(
  spec: LccTargetSpec,
  state: BootstrapPayload,
  excludedSet: Set<string>,
  todayKst: string,
  minDays: number,
  nowKst: string
): Promise<LccPromoFeedItem> {
  let httpStatus: number | undefined;
  let directTitles: string[] = [];
  let wafBlocked = false;

  try {
    const res = await fetch(spec.promoPageUrl, {
      signal: AbortSignal.timeout(4500),
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'ko-KR,ko;q=0.9,en-US;q=0.8',
      },
    });
    httpStatus = res.status;
    if (res.ok) {
      const html = await res.text();
      if (/just a moment|attention required|cloudflare/i.test(html.slice(0, 2500))) {
        wafBlocked = true;
      } else {
        directTitles = extractPromoTitlesFromHtml(html);
      }
    } else if (res.status === 403 || res.status === 429) {
      wafBlocked = true;
    }
  } catch {
    // timeout or network hiccup
  }

  let status: LccMonitorStatus = '직접 확인 필요';
  let detectedTitles = directTitles;
  let note = '';

  if (directTitles.length > 0) {
    status = '공홈 직접 감지';
    note = `${spec.airlineNameKo} 공식 이벤트 페이지 HTML(HTTP ${httpStatus})에서 진행 중인 프로모션 ${directTitles.length}건을 직접 추출했습니다.`;
  } else {
    const rssTitles = await fetchTargetedRssTitles(spec.rssQuery);
    if (rssTitles.length > 0) {
      status = '공식 공지·기사 연동';
      detectedTitles = rssTitles;
      note = wafBlocked
        ? `공홈 보안 차단(HTTP ${httpStatus ?? 403})으로 공식 특가 기사·공지 피드(${rssTitles.length}건)로 보완 감지했습니다. 공홈 바로가기에서 실제 운임을 확인하세요.`
        : `공홈 동적 화면(JS)으로 공식 특가 기사·공지 피드(${rssTitles.length}건)를 연동해 감지했습니다.`;
    } else {
      status = '직접 확인 필요';
      note = wafBlocked
        ? `공홈 보안 차단(HTTP ${httpStatus ?? 403})으로 자동 수집이 제한됩니다. 오른쪽 공홈 바로가기 버튼으로 단독 특가를 직접 확인하세요.`
        : `현재 감지된 신규 프로모션 문구가 없습니다. 공홈 이벤트 페이지에서 상시 확인 가능합니다.`;
    }
  }

  const combinedText = detectedTitles.join(' ');
  const matchedCityCodes = Array.from(
    new Set(
      CITY_MENTION_MAP.filter((m) => m.patterns.some((re) => re.test(combinedText))).map(
        (m) => m.code
      )
    )
  );

  const matchingOffers = state.flights
    .filter((f) => {
      if (!f.isDirect || f.availabilityStatus === '가격 확인 불가') return false;
      if (excludedSet.has(f.countryCode.toUpperCase())) return false;
      if (f.airlineCode !== spec.airlineCode) return false;
      if (diffDaysKst(todayKst, f.departureDate) < minDays) return false;
      if (matchedCityCodes.length > 0 && !matchedCityCodes.includes(f.arrivalCityCode)) {
        return false;
      }
      return true;
    })
    .sort((a, b) => a.listedPrice - b.listedPrice);

  const bestOffer = matchingOffers[0];
  const discountSnippet =
    detectedTitles.find((t) => /%|원|할인|특가|얼리버드|찜|진마켓|사이다/.test(t)) ??
    (detectedTitles[0] || '공홈 이벤트 페이지 직접 확인');

  return {
    airlineCode: spec.airlineCode,
    airlineNameKo: spec.airlineNameKo,
    hubAirports: spec.hubAirports,
    promoPageUrl: spec.promoPageUrl,
    status,
    httpStatus,
    detectedTitles,
    detectedDiscountText: discountSnippet,
    matchedCityCodes,
    matchedOffersCount: matchingOffers.length,
    matchedBestPrice: bestOffer?.listedPrice,
    matchedBestOfferId: bestOffer?.id,
    checkedAtKst: nowKst,
    note,
  };
}

export async function scanKoreanLccOfficialPromos(
  state: BootstrapPayload
): Promise<{
  feeds: LccPromoFeedItem[];
  directCount: number;
  fallbackCount: number;
  checkedAtKst: string;
}> {
  const todayKst = getTodayKstDateString();
  const nowKst = getNowKstString();
  const minDays = Math.max(10, state.settings.minDaysUntilDeparture);
  const excludedSet = new Set(
    [
      ...(state.settings.excludedCountryCodes ?? []).map((c) => c.trim().toUpperCase()),
      ...state.countries.filter((c) => !c.isActive).map((c) => c.code.trim().toUpperCase()),
    ].filter(Boolean)
  );

  const feeds = await Promise.all(
    LCC_TARGETS.map((spec) =>
      probeSingleLcc(spec, state, excludedSet, todayKst, minDays, nowKst)
    )
  );

  state.lccMonitorFeeds = feeds;
  state.lastLccScanAtKst = nowKst;

  const directCount = feeds.filter((f) => f.status === '공홈 직접 감지').length;
  const fallbackCount = feeds.filter((f) => f.status === '공식 공지·기사 연동').length;

  return {
    feeds,
    directCount,
    fallbackCount,
    checkedAtKst: nowKst,
  };
}
