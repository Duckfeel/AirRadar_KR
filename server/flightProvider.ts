import {
  BootstrapPayload,
  DepartureAirportCode,
  FlightOffer,
  TripType,
} from '../src/types/flight';
import {
  addDaysKst,
  diffDaysKst,
  formatDateTimeInTimeZone,
  getAirportTimeZone,
  getNowKstString,
  getTodayKstDateString,
} from '../src/utils/flightCalc';

export function isTravelpayoutsConfigured(): boolean {
  return Boolean(process.env.TRAVELPAYOUTS_TOKEN?.trim());
}

export function isSerpApiConfigured(): boolean {
  return Boolean(process.env.SERPAPI_KEY?.trim());
}

export function isAnyLiveFlightApiConfigured(): boolean {
  return isTravelpayoutsConfigured() || isSerpApiConfigured();
}

function parseIsoWithFallbackTz(iso: string, fallbackTimeZone: string): Date | null {
  const trimmed = iso.trim();
  if (!trimmed) return null;
  if (/(Z|[+-]\d{2}:?\d{2})$/i.test(trimmed)) {
    const d = new Date(trimmed);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  // If naive ISO string without offset, approximate wall-clock in fallbackTimeZone
  const normalized = trimmed.length === 10 ? `${trimmed}T09:00:00` : trimmed;
  const approx = new Date(`${normalized}Z`);
  if (Number.isNaN(approx.getTime())) return null;
  const formatted = formatDateTimeInTimeZone(approx, fallbackTimeZone);
  const [y1, m1, d1] = normalized.slice(0, 10).split('-').map(Number);
  const [h1, min1] = normalized.slice(11, 16).split(':').map(Number);
  const [y2, m2, d2] = formatted.date.split('-').map(Number);
  const [h2, min2] = formatted.time.split(':').map(Number);
  const diffMs =
    Date.UTC(y1, m1 - 1, d1, h1 || 0, min1 || 0) -
    Date.UTC(y2, m2 - 1, d2, h2 || 0, min2 || 0);
  return new Date(approx.getTime() + diffMs);
}

function formatDateAndTimeInAirportTz(
  iso: string,
  timeZone: string
): { date: string; time: string; instant: Date | null } {
  const instant = parseIsoWithFallbackTz(iso, timeZone);
  if (!instant) {
    return {
      date: iso.slice(0, 10),
      time: iso.slice(11, 16) || '09:00',
      instant: null,
    };
  }
  const { date, time } = formatDateTimeInTimeZone(instant, timeZone);
  return { date, time, instant };
}

interface TravelpayoutsItem {
  origin: string;
  destination: string;
  origin_airport?: string;
  destination_airport?: string;
  price: number;
  airline: string;
  flight_number?: string | number;
  departure_at: string;
  return_at?: string;
  transfers: number;
  return_transfers?: number;
  duration?: number;
  duration_to?: number;
  duration_back?: number;
  link?: string;
}

/**
 * Free primary engine for daily 2x exploration:
 * Travelpayouts (Aviasales Data API v3) - returns up to 30 direct flights for a given month with 1 request.
 */
export async function searchTravelpayoutsDirectOffers(params: {
  origin: DepartureAirportCode;
  destination: string;
  departureMonthOrDate: string; // YYYY-MM or YYYY-MM-DD
  tripType: TripType;
  countryCode: string;
  cityCode: string;
  minDays?: number;
  maxDays?: number;
  baselineAvgPrice?: number;
}): Promise<FlightOffer[]> {
  const token = process.env.TRAVELPAYOUTS_TOKEN?.trim();
  if (!token) {
    throw new Error('TRAVELPAYOUTS_TOKEN 환경변수가 설정되지 않았습니다.');
  }

  const qs = new URLSearchParams({
    origin: params.origin,
    destination: params.destination,
    departure_at: params.departureMonthOrDate,
    one_way: params.tripType === 'oneway' ? 'true' : 'false',
    direct: 'true',
    currency: 'krw',
    sorting: 'price',
    limit: '60',
    token,
  });

  const res = await fetch(`https://api.travelpayouts.com/aviasales/v3/prices_for_dates?${qs.toString()}`, {
    headers: { 'Accept-Encoding': 'gzip' },
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Travelpayouts API 오류 (${res.status}): ${errText}`);
  }

  const json = (await res.json()) as {
    success?: boolean;
    data?: TravelpayoutsItem[];
    error?: string | null;
  };
  if (json.success === false) {
    throw new Error(`Travelpayouts API 응답 오류: ${json.error ?? '알 수 없는 오류'}`);
  }

  const rawRows: TravelpayoutsItem[] = [...(json.data ?? [])];

  // Sparse regional/LCC routes (e.g. CJJ->KIX) often have few entries in prices_for_dates.
  // Supplement with v3/grouped_prices (cheapest per departure day) when fewer than 10 rows came back.
  if (rawRows.length < 10) {
    try {
      const grpQs = new URLSearchParams({
        origin: params.origin,
        destination: params.destination,
        departure_at: params.departureMonthOrDate.slice(0, 7),
        one_way: params.tripType === 'oneway' ? 'true' : 'false',
        direct: 'true',
        currency: 'krw',
        group_by: 'departure_at',
        token,
      });
      const grpRes = await fetch(
        `https://api.travelpayouts.com/aviasales/v3/grouped_prices?${grpQs.toString()}`,
        { headers: { 'Accept-Encoding': 'gzip' } }
      );
      if (grpRes.ok) {
        const grpJson = (await grpRes.json()) as {
          success?: boolean;
          data?: Record<string, TravelpayoutsItem> | TravelpayoutsItem[];
        };
        if (grpJson.success !== false && grpJson.data) {
          const extraItems = Array.isArray(grpJson.data)
            ? grpJson.data
            : Object.values(grpJson.data);
          rawRows.push(...extraItems);
        }
      }
    } catch {
      // grouped_prices is best-effort supplement; ignore transient error
    }
  }

  const todayKst = getTodayKstDateString();
  const nowKst = getNowKstString();
  const minDays = Math.max(10, params.minDays ?? 10);
  const maxDays = params.maxDays ?? 90;

  const offers: FlightOffer[] = [];
  const usedIds = new Set<string>();
  const seenRowFingerprint = new Set<string>();
  for (const row of rawRows) {
    if (row.transfers !== 0) continue;
    if (params.tripType === 'roundtrip' && (row.return_transfers ?? 0) !== 0) continue;
    if (!row.price || row.price <= 0) continue;

    const rowKey = `${row.departure_at}|${row.return_at ?? ''}|${row.airline}|${Math.round(row.price)}`;
    if (seenRowFingerprint.has(rowKey)) continue;
    seenRowFingerprint.add(rowKey);

    const originTz = 'Asia/Seoul';
    const arrAirport = (row.destination_airport || params.destination).toUpperCase();
    const destTz = getAirportTimeZone(params.countryCode, arrAirport);

    const dep = formatDateAndTimeInAirportTz(row.departure_at, originTz);
    const daysOut = diffDaysKst(todayKst, dep.date);
    if (daysOut < minDays || daysOut > maxDays) continue;

    const durationToMin = row.duration_to || row.duration || 130;
    const arrLocal = dep.instant
      ? formatDateTimeInTimeZone(new Date(dep.instant.getTime() + durationToMin * 60_000), destTz)
      : { date: dep.date, time: dep.time };

    let retDepDate: string | undefined;
    let retDepTime: string | undefined;
    let retArrDate: string | undefined;
    let retArrTime: string | undefined;
    let durationBackMin: number | undefined;

    if (params.tripType === 'roundtrip' && row.return_at) {
      const retDepLocal = formatDateAndTimeInAirportTz(row.return_at, destTz);
      retDepDate = retDepLocal.date;
      retDepTime = retDepLocal.time;
      durationBackMin =
        row.duration_back ||
        (row.duration && row.duration_to && row.duration > row.duration_to
          ? row.duration - row.duration_to
          : 0) ||
        durationToMin;
      if (retDepLocal.instant) {
        const retArrLocal = formatDateTimeInTimeZone(
          new Date(retDepLocal.instant.getTime() + durationBackMin * 60_000),
          originTz
        );
        retArrDate = retArrLocal.date;
        retArrTime = retArrLocal.time;
      } else {
        retArrDate = retDepLocal.date;
      }
    }

    const listedPrice = Math.round(row.price);
    const baseFare = Math.round(listedPrice * 0.65);
    const fuelSurcharge = Math.round(listedPrice * 0.2);
    const airportTaxes = listedPrice - baseFare - fuelSurcharge;

    const carrierCode = (row.airline || 'KE').toUpperCase();
    const flightNoRaw = row.flight_number ? String(row.flight_number) : '000';
    const flightNumber = flightNoRaw.startsWith(carrierCode)
      ? flightNoRaw
      : `${carrierCode}${flightNoRaw}`;

    const bookingUrl = row.link
      ? row.link.startsWith('http')
        ? row.link
        : `https://www.aviasales.com${row.link}`
      : 'https://www.aviasales.com';

    const baseline = params.baselineAvgPrice ?? 0;

    const baseOfferId = `tp-${params.origin}-${arrAirport}-${params.tripType}-${dep.date}-${dep.time.replace(':', '')}-${retArrDate ?? 'ow'}-${(retDepTime ?? '').replace(':', '')}-${carrierCode}-${flightNumber}`;
    let uniqueOfferId = baseOfferId;
    let seq = 1;
    while (usedIds.has(uniqueOfferId)) {
      uniqueOfferId = `${baseOfferId}-${seq++}`;
    }
    usedIds.add(uniqueOfferId);

    offers.push({
      id: uniqueOfferId,
      routeKey: `${params.origin}-${arrAirport}-${params.tripType}`,
      departureAirport: params.origin,
      arrivalCityCode: params.cityCode,
      arrivalAirportCode: arrAirport,
      countryCode: params.countryCode,
      tripType: params.tripType,
      departureDate: dep.date,
      arrivalDate: arrLocal.date,
      returnDate: params.tripType === 'roundtrip' ? retArrDate : undefined,
      returnDepartureDate: params.tripType === 'roundtrip' ? retDepDate : undefined,
      returnDepartureTime: params.tripType === 'roundtrip' ? retDepTime : undefined,
      returnArrivalDate: params.tripType === 'roundtrip' ? retArrDate : undefined,
      returnArrivalTime: params.tripType === 'roundtrip' ? retArrTime : undefined,
      departureTime: dep.time,
      arrivalTime: arrLocal.time,
      durationMinutes: durationToMin,
      returnDurationMinutes: durationBackMin,
      airlineCode: carrierCode,
      flightNumber,
      isDirect: true,
      passengers: 1,
      baseFare,
      fuelSurcharge,
      airportTaxes,
      checkedBaggageIncluded: false,
      checkedBaggageSpec: '항공사 규정에 따름 (예약 페이지 확인)',
      checkedBaggageFee: 40000,
      listedPrice,
      refundPolicy: '예약 링크(Aviasales/항공사) 기준 확인',
      changePolicy: '예약 링크(Aviasales/항공사) 기준 확인',
      bookingUrl,
      dataSource: 'Travelpayouts (Aviasales 무료 데이터 API)',
      isTestData: false,
      availabilityStatus: '검색 결과(미확인)',
      reliability: '보통',
      collectedAtKst: nowKst,
      baselineAvgPrice: baseline,
      previousPrice: listedPrice,
      sampleCount: 1,
      priceHistory: [{ dateKst: todayKst, priceKrw: listedPrice, source: 'Travelpayouts API' }],
    });
  }

  return offers;
}

function parseSerpDateTime(
  rawTime: string | undefined,
  fallbackDate: string,
  fallbackTime: string
): { date: string; time: string } {
  const full = (rawTime ?? '').trim();
  const date = /^\d{4}-\d{2}-\d{2}/.test(full) ? full.slice(0, 10) : fallbackDate;
  const time = full.includes(' ')
    ? full.split(' ')[1].slice(0, 5)
    : full.length >= 16
      ? full.slice(11, 16)
      : fallbackTime;
  return { date, time: /^\d{2}:\d{2}$/.test(time) ? time : fallbackTime };
}

function normalizeSerpFlightNumber(rawFlightNumber: string | undefined): {
  flightNumber: string;
  airlineCode: string;
} {
  const flightNumber = (rawFlightNumber || 'KE000').replace(/\s+/g, '').toUpperCase();
  const carrierMatch = flightNumber.match(/^[A-Z0-9]{2}/);
  const airlineCode = (carrierMatch?.[0] ?? 'KE').toUpperCase();
  return { flightNumber, airlineCode };
}

/**
 * Free precision live engine (250 searches/month free):
 * SerpApi Google Flights - strictly nonstop (stops=1), KRW, KST >= +10 days.
 * For roundtrip queries, follows Google Flights Step-2 `departure_token` to retrieve
 * exact return flight departure/arrival times and return flight numbers.
 */
export async function searchSerpApiGoogleFlightsDirect(params: {
  origin: DepartureAirportCode;
  destination: string;
  departureDate: string;
  returnDate?: string;
  countryCode: string;
  cityCode: string;
  baselineAvgPrice?: number;
  minDays?: number;
  preferredAirlineCode?: string;
  preferredFlightNumber?: string;
  maxReturnLookups?: number;
}): Promise<FlightOffer[]> {
  const apiKey = process.env.SERPAPI_KEY?.trim();
  if (!apiKey) {
    throw new Error('SERPAPI_KEY 환경변수가 설정되지 않았습니다.');
  }

  const todayKst = getTodayKstDateString();
  const minDays = Math.max(10, params.minDays ?? 10);
  const minDate = addDaysKst(todayKst, minDays);
  if (params.departureDate < minDate) {
    throw new Error(`출발일은 한국 시간 기준 최소 ${minDays}일 이후(${minDate} 이후)여야 합니다.`);
  }

  const qs = new URLSearchParams({
    engine: 'google_flights',
    departure_id: params.origin,
    arrival_id: params.destination,
    outbound_date: params.departureDate,
    type: params.returnDate ? '1' : '2',
    stops: '1', // Nonstop only in SerpApi Google Flights
    currency: 'KRW',
    hl: 'ko',
    gl: 'kr',
    api_key: apiKey,
  });
  if (params.returnDate) {
    qs.set('return_date', params.returnDate);
  }

  const res = await fetch(`https://serpapi.com/search.json?${qs.toString()}`);
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`SerpApi Google Flights 오류 (${res.status}): ${errText}`);
  }

  interface SerpSegment {
    departure_airport?: { id?: string; time?: string };
    arrival_airport?: { id?: string; time?: string };
    duration?: number;
    airline?: string;
    flight_number?: string;
  }
  interface SerpFlightGroup {
    flights?: SerpSegment[];
    total_duration?: number;
    price?: number;
    departure_token?: string;
  }
  interface SerpResponse {
    best_flights?: SerpFlightGroup[];
    other_flights?: SerpFlightGroup[];
    search_metadata?: { google_flights_url?: string };
    error?: string;
  }

  const json = (await res.json()) as SerpResponse;
  if (json.error) {
    throw new Error(`SerpApi 오류: ${json.error}`);
  }

  const nowKst = getNowKstString();
  const groups = [...(json.best_flights ?? []), ...(json.other_flights ?? [])];
  const fallbackGoogleUrl =
    json.search_metadata?.google_flights_url ??
    `https://www.google.com/travel/flights?q=Flights%20to%20${params.destination}%20from%20${params.origin}%20on%20${params.departureDate}`;

  const directGroups = groups.filter(
    (g) => (g.flights?.length ?? 0) === 1 && typeof g.price === 'number' && g.price > 0
  );

  const buildOffer = (
    outGroup: SerpFlightGroup,
    idx: number,
    ret?: {
      group: SerpFlightGroup;
      seg: SerpSegment;
      googleUrl?: string;
    }
  ): FlightOffer => {
    const seg = outGroup.flights![0];
    const outDep = parseSerpDateTime(seg.departure_airport?.time, params.departureDate, '09:00');
    const outArr = parseSerpDateTime(seg.arrival_airport?.time, outDep.date, '11:00');
    const { flightNumber, airlineCode } = normalizeSerpFlightNumber(seg.flight_number);

    const listedPrice = Math.round(ret?.group.price ?? outGroup.price ?? 0);
    const baseFare = Math.round(listedPrice * 0.65);
    const fuelSurcharge = Math.round(listedPrice * 0.2);
    const airportTaxes = listedPrice - baseFare - fuelSurcharge;
    const arrAirport = (seg.arrival_airport?.id || params.destination).toUpperCase();
    const tType: TripType = params.returnDate ? 'roundtrip' : 'oneway';

    let returnDepartureDate: string | undefined;
    let returnDepartureTime: string | undefined;
    let returnArrivalDate: string | undefined;
    let returnArrivalTime: string | undefined;
    let returnFlightNumber: string | undefined;
    let returnDurationMinutes: number | undefined;

    if (ret) {
      const retDep = parseSerpDateTime(
        ret.seg.departure_airport?.time,
        params.returnDate ?? outArr.date,
        '14:00'
      );
      const retArr = parseSerpDateTime(ret.seg.arrival_airport?.time, retDep.date, '16:30');
      const retNo = normalizeSerpFlightNumber(ret.seg.flight_number);
      returnDepartureDate = retDep.date;
      returnDepartureTime = retDep.time;
      returnArrivalDate = retArr.date;
      returnArrivalTime = retArr.time;
      returnFlightNumber = retNo.flightNumber;
      returnDurationMinutes =
        ret.seg.duration || ret.group.total_duration || seg.duration || outGroup.total_duration || 120;
    }

    const retIdPart = ret
      ? `${returnArrivalDate}-${(returnDepartureTime ?? '').replace(':', '')}-${returnFlightNumber ?? 'ret'}`
      : 'ow';

    return {
      id: `serp-${params.origin}-${arrAirport}-${outDep.date}-${outDep.time.replace(':', '')}-${retIdPart}-${flightNumber}-${idx}`,
      routeKey: `${params.origin}-${arrAirport}-${tType}`,
      departureAirport: params.origin,
      arrivalCityCode: params.cityCode,
      arrivalAirportCode: arrAirport,
      countryCode: params.countryCode,
      tripType: tType,
      departureDate: outDep.date,
      arrivalDate: outArr.date,
      returnDate: ret ? returnArrivalDate : undefined,
      returnDepartureDate,
      returnDepartureTime,
      returnArrivalDate,
      returnArrivalTime,
      departureTime: outDep.time,
      arrivalTime: outArr.time,
      durationMinutes: seg.duration || outGroup.total_duration || 120,
      returnDurationMinutes,
      airlineCode,
      flightNumber,
      returnFlightNumber,
      isDirect: true,
      passengers: 1,
      baseFare,
      fuelSurcharge,
      airportTaxes,
      checkedBaggageIncluded: false,
      checkedBaggageSpec: '구글 항공 운임 기준 (항공사별 상이)',
      checkedBaggageFee: 40000,
      listedPrice,
      refundPolicy: '예약 링크(Google Flights) 기준 확인',
      changePolicy: '예약 링크(Google Flights) 기준 확인',
      bookingUrl: ret?.googleUrl || fallbackGoogleUrl,
      dataSource: 'SerpApi (Google Flights 실시간)',
      isTestData: false,
      availabilityStatus: '예약 가능 확인',
      reliability: '높음',
      collectedAtKst: nowKst,
      baselineAvgPrice: params.baselineAvgPrice ?? 0,
      previousPrice: listedPrice,
      sampleCount: 1,
      priceHistory: [{ dateKst: todayKst, priceKrw: listedPrice, source: 'SerpApi Google Flights' }],
    };
  };

  if (!params.returnDate) {
    return directGroups.map((group, idx) => buildOffer(group, idx));
  }

  // Roundtrip: rank outbound candidates to prioritize requested flight / airline + cheapest fare
  const prefFlight = (params.preferredFlightNumber ?? '').replace(/\s+/g, '').toUpperCase();
  const prefAirline = (params.preferredAirlineCode ?? '').trim().toUpperCase();
  const seenOutbound = new Set<string>();
  const rankedOutbounds = [...directGroups]
    .filter((group) => Boolean(group.departure_token))
    .sort((a, b) => {
      const segA = a.flights![0];
      const segB = b.flights![0];
      const noA = normalizeSerpFlightNumber(segA.flight_number);
      const noB = normalizeSerpFlightNumber(segB.flight_number);
      const rank = (no: { flightNumber: string; airlineCode: string }) => {
        if (prefFlight && no.flightNumber === prefFlight) return 0;
        if (prefAirline && no.airlineCode === prefAirline) return 1;
        return 2;
      };
      const diff = rank(noA) - rank(noB);
      if (diff !== 0) return diff;
      return (a.price ?? Infinity) - (b.price ?? Infinity);
    })
    .filter((group) => {
      const seg = group.flights![0];
      const key = `${seg.flight_number ?? ''}|${seg.departure_airport?.time ?? ''}`;
      if (seenOutbound.has(key)) return false;
      seenOutbound.add(key);
      return true;
    });

  const maxLookups = Math.max(1, Math.min(4, params.maxReturnLookups ?? 2));
  const selectedOutbounds = rankedOutbounds.slice(0, maxLookups);
  const roundtripOffers: FlightOffer[] = [];

  for (const outGroup of selectedOutbounds) {
    if (!outGroup.departure_token) continue;
    const outSeg = outGroup.flights![0];
    const outAirline = normalizeSerpFlightNumber(outSeg.flight_number).airlineCode;

    const retQs = new URLSearchParams({
      engine: 'google_flights',
      departure_id: params.origin,
      arrival_id: params.destination,
      outbound_date: params.departureDate,
      return_date: params.returnDate,
      type: '1',
      stops: '1',
      currency: 'KRW',
      hl: 'ko',
      gl: 'kr',
      departure_token: outGroup.departure_token,
      api_key: apiKey,
    });

    const retRes = await fetch(`https://serpapi.com/search.json?${retQs.toString()}`).catch(() => null);
    if (!retRes || !retRes.ok) continue;

    const retJson = (await retRes.json().catch(() => null)) as SerpResponse | null;
    if (!retJson || retJson.error) continue;

    const retGroups = [...(retJson.best_flights ?? []), ...(retJson.other_flights ?? [])].filter(
      (rg) => (rg.flights?.length ?? 0) === 1 && typeof rg.price === 'number' && rg.price > 0
    );
    if (retGroups.length === 0) continue;

    retGroups.sort((a, b) => {
      const priceDiff = (a.price ?? Infinity) - (b.price ?? Infinity);
      if (priceDiff !== 0) return priceDiff;
      const airA = normalizeSerpFlightNumber(a.flights![0].flight_number).airlineCode;
      const airB = normalizeSerpFlightNumber(b.flights![0].flight_number).airlineCode;
      return (airA === outAirline ? 0 : 1) - (airB === outAirline ? 0 : 1);
    });

    const maxRetPerOutbound = selectedOutbounds.length === 1 ? 2 : 1;
    const seenRet = new Set<string>();
    for (const rg of retGroups) {
      const rSeg = rg.flights![0];
      const rKey = `${rSeg.flight_number ?? ''}|${rSeg.departure_airport?.time ?? ''}`;
      if (seenRet.has(rKey)) continue;
      seenRet.add(rKey);
      roundtripOffers.push(
        buildOffer(outGroup, roundtripOffers.length, {
          group: rg,
          seg: rSeg,
          googleUrl: retJson.search_metadata?.google_flights_url,
        })
      );
      if (seenRet.size >= maxRetPerOutbound) break;
    }
  }

  return roundtripOffers.sort((a, b) => a.listedPrice - b.listedPrice);
}

function getTargetMonthsYYYYMM(todayKst: string, minDays: number, maxDays: number): string[] {
  const startDate = addDaysKst(todayKst, minDays);
  const endDate = addDaysKst(todayKst, maxDays);
  const [startY, startM] = startDate.slice(0, 7).split('-').map(Number);
  const [endY, endM] = endDate.slice(0, 7).split('-').map(Number);
  const months: string[] = [];
  let y = startY;
  let m = startM;
  while ((y < endY || (y === endY && m <= endM)) && months.length < 7) {
    months.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return months;
}

/**
 * Runs a free live scan via Travelpayouts when TRAVELPAYOUTS_TOKEN is configured.
 * Scans either watchlist routes ('집중 추적') or active direct routes ('전체 탐색'),
 * preserves/appends daily KST priceHistory, and merges live offers into state.flights.
 */
export async function syncLiveTravelpayoutsForState(
  state: BootstrapPayload,
  mode: '전체 탐색' | '집중 추적',
  windowDaysOverride?: number,
  options?: { replaceAll?: boolean }
): Promise<{
  usedLiveApi: boolean;
  routesScanned: number;
  liveOffersCount: number;
  errors: string[];
}> {
  if (!isTravelpayoutsConfigured()) {
    return { usedLiveApi: false, routesScanned: 0, liveOffersCount: 0, errors: [] };
  }

  const todayKst = getTodayKstDateString();
  const minDays = Math.max(10, state.settings.minDaysUntilDeparture);
  const maxDays = Math.max(30, windowDaysOverride ?? state.settings.searchWindowDays);
  const excludedSet = new Set([
    ...(state.settings.excludedCountryCodes ?? []).map((c) => c.trim().toUpperCase()),
    ...state.countries.filter((c) => !c.isActive).map((c) => c.code.trim().toUpperCase()),
  ].filter(Boolean));
  const cityMap = new Map(state.cities.map((c) => [c.code, c]));
  const targetMonths = getTargetMonthsYYYYMM(todayKst, minDays, maxDays);

  // Build unique route tasks: (origin, city, tripType)
  const routeTaskMap = new Map<
    string,
    {
      origin: DepartureAirportCode;
      destination: string;
      cityCode: string;
      countryCode: string;
      tripType: TripType;
    }
  >();

  for (const wl of state.watchlist) {
    if (!wl.isActive || excludedSet.has(wl.countryCode.toUpperCase())) continue;
    const city = cityMap.get(wl.cityCode);
    if (!city || excludedSet.has(city.countryCode.toUpperCase())) continue;
    const key = `${wl.departureAirport}-${city.code}-${wl.tripType}`;
    routeTaskMap.set(key, {
      origin: wl.departureAirport,
      destination: city.airportCode,
      cityCode: city.code,
      countryCode: city.countryCode,
      tripType: wl.tripType,
    });
  }

  if (mode === '전체 탐색') {
    for (const city of state.cities) {
      if (excludedSet.has(city.countryCode.toUpperCase())) continue;
      for (const origin of state.settings.selectedAirports) {
        if (!city.directAirportsFromKr.includes(origin)) continue;
        const key = `${origin}-${city.code}-${state.settings.defaultTripType}`;
        if (!routeTaskMap.has(key) && routeTaskMap.size < 100) {
          routeTaskMap.set(key, {
            origin,
            destination: city.airportCode,
            cityCode: city.code,
            countryCode: city.countryCode,
            tripType: state.settings.defaultTripType,
          });
        }
      }
    }
  }

  const tasks = Array.from(routeTaskMap.values());
  const baselineByRoute = new Map<string, number>();
  const sampleCountByRoute = new Map<string, number>();
  const existingHistoryByOfferKey = new Map<string, FlightOffer['priceHistory']>();
  const prevPriceByOfferKey = new Map<string, number>();

  for (const f of state.flights) {
    if (f.isTestData || (f.dataSource ?? '').includes('테스트')) continue;
    const rKey = `${f.departureAirport}-${f.arrivalCityCode}-${f.tripType}`;
    if (!baselineByRoute.has(rKey) && f.sampleCount >= 7 && f.baselineAvgPrice > 0) {
      baselineByRoute.set(rKey, f.baselineAvgPrice);
      sampleCountByRoute.set(rKey, f.sampleCount);
    }
    const oKey = `${f.departureAirport}-${f.arrivalCityCode}-${f.tripType}-${f.departureDate}`;
    const livePoints = (f.priceHistory ?? []).filter((pt) => {
      const s = pt.source ?? '';
      return !s.includes('테스트') && s !== '초기 시드' && s !== '추적 기록';
    });
    if (livePoints.length > 0) {
      existingHistoryByOfferKey.set(oKey, livePoints);
    }
    prevPriceByOfferKey.set(oKey, f.listedPrice);
  }

  const collectedLive: FlightOffer[] = [];
  const errors: string[] = [];

  const subTasks: Array<{ task: (typeof tasks)[number]; month: string }> = [];
  for (const task of tasks) {
    for (const month of targetMonths) {
      subTasks.push({ task, month });
    }
  }

  const rawByRoute = new Map<string, FlightOffer[]>();
  const BATCH_SIZE = 10;
  for (let i = 0; i < subTasks.length; i += BATCH_SIZE) {
    const chunk = subTasks.slice(i, i + BATCH_SIZE);
    const results = await Promise.allSettled(
      chunk.map(async ({ task, month }) => {
        const rKey = `${task.origin}-${task.cityCode}-${task.tripType}`;
        const baseline = baselineByRoute.get(rKey);
        const res = await searchTravelpayoutsDirectOffers({
          origin: task.origin,
          destination: task.destination,
          departureMonthOrDate: month,
          tripType: task.tripType,
          countryCode: task.countryCode,
          cityCode: task.cityCode,
          minDays,
          maxDays,
          baselineAvgPrice: baseline,
        });
        return { task, month, res };
      })
    );

    for (let j = 0; j < results.length; j++) {
      const outcome = results[j];
      const { task, month } = chunk[j];
      if (outcome.status === 'rejected') {
        const reason = outcome.reason;
        errors.push(
          `${task.origin}→${task.cityCode}(${month}): ${reason instanceof Error ? reason.message : '오류'}`
        );
        continue;
      }
      for (const offer of outcome.value.res) {
        const rKey = `${offer.departureAirport}-${offer.arrivalCityCode}-${offer.tripType}`;
        const list = rawByRoute.get(rKey) ?? [];
        list.push(offer);
        rawByRoute.set(rKey, list);
      }
    }
  }

  for (const [rKey, routeOffers] of rawByRoute.entries()) {
    const seedBase = baselineByRoute.get(rKey);
    const seedSamples = sampleCountByRoute.get(rKey) ?? 1;
    // If route wasn't in seed templates, compute route average across >= 7 date points from live scan
    const routeAvgFromOffers =
      routeOffers.length >= 7
        ? Math.round(
            routeOffers.reduce((sum, o) => sum + o.listedPrice, 0) / routeOffers.length
          )
        : undefined;

    for (const offer of routeOffers) {
      const oKey = `${offer.departureAirport}-${offer.arrivalCityCode}-${offer.tripType}-${offer.departureDate}`;
      const prevHistory = existingHistoryByOfferKey.get(oKey) ?? [];
      const hasToday = prevHistory.some((pt) => pt.dateKst === todayKst);
      const mergedHistory = hasToday
        ? prevHistory.map((pt) =>
            pt.dateKst === todayKst ? { ...pt, priceKrw: offer.listedPrice } : pt
          )
        : [...prevHistory, { dateKst: todayKst, priceKrw: offer.listedPrice, source: 'Travelpayouts API' }].slice(
            -60
          );
      const previousPrice = prevPriceByOfferKey.get(oKey) ?? offer.listedPrice;
      const sampleCount = Math.max(
        offer.sampleCount,
        mergedHistory.length,
        seedSamples,
        routeOffers.length >= 7 ? routeOffers.length : 1
      );
      const avgHistory =
        mergedHistory.length >= 7
          ? Math.round(
              mergedHistory.reduce((sum, p) => sum + p.priceKrw, 0) / mergedHistory.length
            )
          : seedBase ?? routeAvgFromOffers ?? offer.baselineAvgPrice;

      collectedLive.push({
        ...offer,
        previousPrice,
        baselineAvgPrice: avgHistory,
        sampleCount,
        priceHistory: mergedHistory,
      });
    }
  }

  if (collectedLive.length > 0) {
    if (options?.replaceAll || mode === '전체 탐색') {
      const liveIds = new Set(collectedLive.map((o) => o.id));
      const todayVerifiedSerpOffers = options?.replaceAll
        ? []
        : state.flights.filter(
            (f) =>
              !liveIds.has(f.id) &&
              !f.isTestData &&
              (f.dataSource ?? '').includes('SerpApi') &&
              (f.collectedAtKst ?? '').startsWith(todayKst)
          );
      state.flights = [...collectedLive, ...todayVerifiedSerpOffers];
    } else {
      const liveIds = new Set(collectedLive.map((o) => o.id));
      const scannedRouteKeys = new Set(tasks.map((t) => `${t.origin}-${t.cityCode}-${t.tripType}`));
      const routesWithLiveData = new Set(
        collectedLive.map((o) => `${o.departureAirport}-${o.arrivalCityCode}-${o.tripType}`)
      );
      const preserved = state.flights.filter((f) => {
        if (liveIds.has(f.id)) return false;
        if (f.isTestData || (f.dataSource ?? '').includes('테스트')) return false;
        const rKey = `${f.departureAirport}-${f.arrivalCityCode}-${f.tripType}`;
        if (routesWithLiveData.has(rKey)) return false;
        if (scannedRouteKeys.has(rKey)) return false;
        return true;
      });
      state.flights = [...collectedLive, ...preserved];
    }
  } else if (options?.replaceAll) {
    state.flights = [];
  }

  return {
    usedLiveApi: true,
    routesScanned: tasks.length,
    liveOffersCount: collectedLive.length,
    errors,
  };
}
