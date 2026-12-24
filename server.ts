import 'dotenv/config';
import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  CreditCard,
  CustomRadarRule,
  EnrichedFlightOffer,
  FlightOffer,
  NotificationItem,
  Promotion,
  SearchLog,
  TripType,
  VerifyFlightResponse,
  WatchlistItem,
} from './src/types/flight';
import {
  addDaysKst,
  computeDealGrade,
  diffDaysKst,
  enrichFlights,
  findBestOfferForRadar,
  getFlightScheduleDisplay,
  getNowKstString,
  getRadarEffectivePrice,
  getTodayKstDateString,
  hasCompleteFlightSchedule,
} from './src/utils/flightCalc';
import {
  isAnyLiveFlightApiConfigured,
  isSerpApiConfigured,
  isTravelpayoutsConfigured,
  searchSerpApiGoogleFlightsDirect,
  searchTravelpayoutsDirectOffers,
  syncLiveTravelpayoutsForState,
} from './server/flightProvider';
import { scanKoreanLccOfficialPromos } from './server/lccMonitor';
import { runPromoNewsScanAndCrossVerify } from './server/promoFeed';
import {
  discoverTelegramChats,
  isTelegramConfigured,
  sendTelegramAlert,
} from './server/telegram';
import { loadState, resetStateToSeed, saveState } from './server/store';

// LCCs that sell direct / on Aviasales OTAs without feeding live seats to Google Flights
const CARRIERS_NOT_ON_GOOGLE_FLIGHTS = new Set(['RF']);

function formatTelegramRouteLine(
  routeLabel: string,
  offer: Pick<
    FlightOffer,
    | 'tripType'
    | 'departureDate'
    | 'arrivalDate'
    | 'returnDate'
    | 'returnDepartureDate'
    | 'returnArrivalDate'
  >
): string {
  const sched = getFlightScheduleDisplay(offer);
  const outboundShift =
    offer.arrivalDate && offer.departureDate
      ? diffDaysKst(offer.departureDate, offer.arrivalDate)
      : 0;
  const shiftTag =
    outboundShift > 0 ? `+${outboundShift}일` : outboundShift < 0 ? `${outboundShift}일` : '';
  const parts: string[] = [];
  if (sched.isRoundtrip && sched.tripDays !== null) {
    parts.push(`${sched.tripDays}일 일정`);
  }
  if (shiftTag) {
    parts.push(shiftTag);
  }
  return parts.length > 0 ? `노선: ${routeLabel} (${parts.join(', ')})` : `노선: ${routeLabel}`;
}

function formatTelegramScheduleLines(
  offer: Pick<
    FlightOffer,
    | 'tripType'
    | 'departureDate'
    | 'departureTime'
    | 'arrivalDate'
    | 'arrivalTime'
    | 'returnDate'
    | 'returnDepartureDate'
    | 'returnDepartureTime'
    | 'returnArrivalDate'
    | 'returnArrivalTime'
    | 'flightNumber'
    | 'returnFlightNumber'
  >
): string[] {
  const sched = getFlightScheduleDisplay(offer);
  const outFlightNo = offer.flightNumber ? ` (${offer.flightNumber})` : '';
  const lines = [`가는편: ${sched.outboundSummary}${outFlightNo}`];
  if (sched.isRoundtrip) {
    const retFlightNo = offer.returnFlightNumber ? ` (${offer.returnFlightNumber})` : '';
    if (sched.hasReturnTimes) {
      const retDepD = sched.returnDepartureDate ?? sched.returnArrivalDate ?? '';
      const retArrD = sched.returnArrivalDate ?? retDepD;
      const arrPrefix = retArrD && retDepD && retArrD !== retDepD ? `${retArrD} ` : '';
      lines.push(
        `오는편(귀국): ${retDepD} ${offer.returnDepartureTime} 현지 출발 → ${arrPrefix}${offer.returnArrivalTime} 한국 도착${retFlightNo}`
      );
    } else {
      lines.push(`오는편(귀국): ${sched.returnSummary ?? '시간 미확인'}${retFlightNo}`);
    }
  } else {
    lines.push('여정: 편도 직항');
  }
  return lines;
}

function buildActiveEnrichedPool(
  state: ReturnType<typeof loadState>,
  todayKst: string
): EnrichedFlightOffer[] {
  const excludedSet = new Set(
    [
      ...(state.settings.excludedCountryCodes ?? []).map((c) => c.trim().toUpperCase()),
      ...state.countries.filter((c) => !c.isActive).map((c) => c.code.trim().toUpperCase()),
    ].filter(Boolean)
  );
  const disabledAirlines = new Set(
    state.airlines.filter((a) => !a.isMonitored).map((a) => a.code)
  );
  const filtered = state.flights.filter(
    (f) =>
      f.isDirect &&
      f.availabilityStatus !== '가격 확인 불가' &&
      !excludedSet.has(f.countryCode.toUpperCase()) &&
      !disabledAirlines.has(f.airlineCode)
  );
  return enrichFlights(
    filtered,
    state.cities,
    state.countries,
    state.airlines,
    state.creditCards,
    state.promotions,
    state.settings.requireCheckedBaggage,
    null,
    todayKst
  );
}

function recordRadarPricePoint(
  radar: CustomRadarRule,
  todayKst: string,
  priceKrw: number,
  source: string
): number | null {
  const history = Array.isArray(radar.priceHistory) ? [...radar.priceHistory] : [];
  const lastDifferent = [...history].reverse().find((pt) => pt.dateKst !== todayKst) ?? null;
  const existingTodayIdx = history.findIndex((pt) => pt.dateKst === todayKst);
  if (existingTodayIdx >= 0) {
    history[existingTodayIdx] = {
      dateKst: todayKst,
      priceKrw,
      source,
    };
  } else {
    history.push({ dateKst: todayKst, priceKrw, source });
  }
  history.sort((a, b) => a.dateKst.localeCompare(b.dateKst));
  radar.priceHistory = history.slice(-60);
  return lastDifferent ? lastDifferent.priceKrw : null;
}

async function evaluateSingleCustomRadar(
  state: ReturnType<typeof loadState>,
  radar: CustomRadarRule,
  enrichedPool: EnrichedFlightOffer[],
  nowKst: string,
  todayKst: string,
  existingNewNotifs: NotificationItem[],
  options?: { sendTelegram?: boolean }
): Promise<{ matchedOffer: EnrichedFlightOffer | null; notification: NotificationItem | null }> {
  const minDays = Math.max(10, state.settings.minDaysUntilDeparture);
  const airportMap = new Map(state.airports.map((a) => [a.code, a]));
  radar.lastCheckedKst = nowKst;

  const best = findBestOfferForRadar(enrichedPool, radar, minDays);
  if (!best) {
    return { matchedOffer: null, notification: null };
  }

  const effectivePrice = getRadarEffectivePrice(best, radar.includeBaggage);
  const prevPrice = recordRadarPricePoint(radar, todayKst, effectivePrice, best.dataSource);

  const retArrDate = best.returnArrivalDate ?? best.returnDate;
  const sched = getFlightScheduleDisplay(best);
  radar.lastMatchedOfferId = best.id;
  radar.lastMatchedPriceKrw = effectivePrice;
  radar.lastMatchedSummary = `${best.departureAirport}→${best.cityNameKo} · 가는편 ${sched.outboundSummary}${
    sched.isRoundtrip && sched.returnSummary ? ` · 귀국 ${sched.returnSummary}` : ''
  } · ${best.airlineNameKo} · ${best.scheduleLabel} · 연차 ${best.requiredAnnualLeaveDays}일`;

  const hitTarget = effectivePrice <= radar.targetPriceKrw;
  const fixedPriceDropped =
    radar.mode === 'fixed_date' && prevPrice !== null && prevPrice - effectivePrice >= 5000;

  if (!hitTarget && !fixedPriceDropped) {
    return { matchedOffer: best, notification: null };
  }

  const depName =
    airportMap.get(best.departureAirport)?.nameKo.replace('국제공항', '') ??
    best.departureAirport;
  const routeLabel = `${depName}(${best.departureAirport}) → ${best.cityNameKo}(${best.arrivalAirportCode})`;
  const bestRetDate = retArrDate ?? '';

  const alreadyAlerted = [...existingNewNotifs, ...state.notifications].some(
    (n) =>
      n.routeLabel === routeLabel &&
      n.departureDate === best.departureDate &&
      (n.returnArrivalDate ?? n.returnDate ?? '') === bestRetDate &&
      n.currentPrice <= effectivePrice
  );
  if (alreadyAlerted) {
    return { matchedOffer: best, notification: null };
  }

  const baselineUsed =
    best.effectiveBaselinePrice > 0 ? best.effectiveBaselinePrice : best.listedPrice;
  const { discountRate, dealGrade } = computeDealGrade(
    effectivePrice,
    baselineUsed,
    Math.max(best.sampleCount, 7)
  );
  const savedChatId = state.settings.alertChannels.telegramChatId;
  const canSendTelegram =
    options?.sendTelegram !== false &&
    state.settings.alertChannels.telegram &&
    isTelegramConfigured(savedChatId);

  const reason: NotificationItem['reason'] = hitTarget
    ? '맞춤 레이더 달성'
    : '고정 일정 가격 하락';

  const notif: NotificationItem = {
    id: `notif-radar-${Date.now()}-${radar.id}`,
    title:
      reason === '고정 일정 가격 하락'
        ? `[고정 일정 가격 하락 · ${radar.name}]`
        : `[맞춤 레이더 목표 달성 · ${radar.name}]`,
    routeLabel,
    departureDate: best.departureDate,
    departureTime: best.departureTime,
    arrivalDate: best.arrivalDate,
    arrivalTime: best.arrivalTime,
    returnDate: retArrDate,
    returnDepartureDate: best.returnDepartureDate,
    returnDepartureTime: best.returnDepartureTime,
    returnArrivalDate: best.returnArrivalDate,
    returnArrivalTime: best.returnArrivalTime,
    airlineName: best.airlineNameKo,
    isDirect: true,
    currentPrice: effectivePrice,
    baselinePrice: baselineUsed,
    discountRate,
    dealGrade,
    baggageText:
      radar.includeBaggage || best.checkedBaggageIncluded
        ? best.checkedBaggageSpec
        : '미포함',
    reliability: best.reliability,
    checkedTimeKst: nowKst.slice(11, 16),
    bookingUrl: best.bookingUrl,
    channel: canSendTelegram ? '텔레그램' : '웹브라우저',
    reason,
    isRead: false,
    isTestData: best.isTestData,
    createdAtKst: nowKst,
  };

  if (canSendTelegram) {
    const msg = [
      notif.title,
      formatTelegramRouteLine(notif.routeLabel, best),
      ...formatTelegramScheduleLines(best),
      `시간대: ${best.scheduleLabel} · 연차 ${best.requiredAnnualLeaveDays}일`,
      `항공사: ${notif.airlineName} (직항 · ${best.availabilityStatus})`,
      `현재 가격: ${notif.currentPrice.toLocaleString('ko-KR')}원 (목표 ${radar.targetPriceKrw.toLocaleString('ko-KR')}원)`,
      `수하물: ${notif.baggageText}`,
      `예약 확인: ${notif.bookingUrl}`,
    ].join('\n');
    await sendTelegramAlert(msg, { chatId: savedChatId }).catch(() => null);
  }

  return { matchedOffer: best, notification: notif };
}

async function verifySingleOfferLive(
  state: ReturnType<typeof loadState>,
  params: {
    offerId?: string;
    origin: 'ICN' | 'GMP' | 'CJJ' | 'PUS';
    destination: string;
    departureDate: string;
    returnDate?: string;
    countryCode: string;
    cityCode: string;
    airlineCode?: string;
    flightNumber?: string;
    listedPrice?: number;
    maxReturnLookups?: number;
  }
): Promise<VerifyFlightResponse> {
  const checkedAtKst = getNowKstString();
  if (!isSerpApiConfigured()) {
    return {
      verified: false,
      status: 'API_NOT_CONFIGURED',
      message: '실시간 검증용 SerpApi Google Flights 키가 설정되지 않았습니다.',
      checkedAtKst,
      matchedOffer: null,
      liveOffers: [],
    };
  }

  const existingOffer = params.offerId
    ? state.flights.find((f) => f.id === params.offerId)
    : undefined;
  const airlineCode = (params.airlineCode ?? existingOffer?.airlineCode ?? '').toUpperCase();
  const flightNumber = (params.flightNumber ?? existingOffer?.flightNumber ?? '').toUpperCase();
  const previousPrice = params.listedPrice ?? existingOffer?.listedPrice;
  const airlineName =
    state.airlines.find((a) => a.code === airlineCode)?.nameKo ?? airlineCode;

  const liveOffers = await searchSerpApiGoogleFlightsDirect({
    origin: params.origin,
    destination: params.destination,
    departureDate: params.departureDate,
    returnDate: params.returnDate,
    countryCode: params.countryCode,
    cityCode: params.cityCode,
    baselineAvgPrice: existingOffer?.baselineAvgPrice,
    minDays: Math.max(10, state.settings.minDaysUntilDeparture),
    preferredAirlineCode: airlineCode || undefined,
    preferredFlightNumber: flightNumber || undefined,
    maxReturnLookups: params.maxReturnLookups ?? 2,
  });

  const completeLiveOffers = liveOffers.filter((o) => hasCompleteFlightSchedule(o));
  if (completeLiveOffers.length > 0) {
    const existingIds = new Set(completeLiveOffers.map((o) => o.id));
    state.flights = [
      ...completeLiveOffers,
      ...state.flights.filter((f) => !existingIds.has(f.id)),
    ];
  }

  const sameFlight = flightNumber
    ? liveOffers.find((o) => o.flightNumber.toUpperCase() === flightNumber)
    : undefined;
  const sameAirline = airlineCode
    ? liveOffers
        .filter((o) => o.airlineCode.toUpperCase() === airlineCode)
        .sort((a, b) => a.listedPrice - b.listedPrice)[0]
    : undefined;
  const cheapestLive = [...liveOffers].sort((a, b) => a.listedPrice - b.listedPrice)[0];
  const matchedOffer = sameFlight ?? sameAirline ?? null;

  if (matchedOffer) {
    const delta =
      typeof previousPrice === 'number' ? matchedOffer.listedPrice - previousPrice : 0;
    const updatedFields: Partial<FlightOffer> = {
      listedPrice: matchedOffer.listedPrice,
      baseFare: matchedOffer.baseFare,
      fuelSurcharge: matchedOffer.fuelSurcharge,
      airportTaxes: matchedOffer.airportTaxes,
      bookingUrl: matchedOffer.bookingUrl,
      departureDate: matchedOffer.departureDate,
      arrivalDate: matchedOffer.arrivalDate,
      departureTime: matchedOffer.departureTime,
      arrivalTime: matchedOffer.arrivalTime,
      flightNumber: matchedOffer.flightNumber || existingOffer?.flightNumber,
      durationMinutes: matchedOffer.durationMinutes || existingOffer?.durationMinutes,
      returnDate: matchedOffer.returnArrivalDate ?? matchedOffer.returnDate ?? existingOffer?.returnDate,
      returnDepartureDate: matchedOffer.returnDepartureDate ?? existingOffer?.returnDepartureDate,
      returnDepartureTime: matchedOffer.returnDepartureTime ?? existingOffer?.returnDepartureTime,
      returnArrivalDate: matchedOffer.returnArrivalDate ?? existingOffer?.returnArrivalDate,
      returnArrivalTime: matchedOffer.returnArrivalTime ?? existingOffer?.returnArrivalTime,
      returnFlightNumber: matchedOffer.returnFlightNumber ?? existingOffer?.returnFlightNumber,
      returnDurationMinutes: matchedOffer.returnDurationMinutes ?? existingOffer?.returnDurationMinutes,
      availabilityStatus: '예약 가능 확인',
      reliability: '높음',
      dataSource: 'SerpApi (Google Flights 실시간 검증 완료)',
      collectedAtKst: checkedAtKst,
    };

    if (existingOffer) {
      state.flights = state.flights.map((f) =>
        f.id === existingOffer.id ? { ...f, ...updatedFields } : f
      );
    }

    const updatedOffer: FlightOffer = existingOffer
      ? { ...existingOffer, ...updatedFields }
      : matchedOffer;

    const changed = typeof previousPrice === 'number' && Math.abs(delta) >= 1000;
    return {
      verified: true,
      status: changed ? 'PRICE_CHANGED' : 'VERIFIED_AVAILABLE',
      message: changed
        ? `Google Flights 실시간 좌석이 확인되었으나 가격이 변동되었습니다 (${previousPrice!.toLocaleString('ko-KR')}원 → ${matchedOffer.listedPrice.toLocaleString('ko-KR')}원).`
        : `Google Flights 실시간 조회 결과 직항 잔여 좌석 및 가격(${matchedOffer.listedPrice.toLocaleString('ko-KR')}원)이 확인되었습니다.`,
      checkedAtKst,
      previousPrice,
      livePrice: matchedOffer.listedPrice,
      priceDeltaKrw: delta,
      googleFlightsUrl: matchedOffer.bookingUrl,
      matchedOffer: updatedOffer,
      liveOffers,
    };
  }

  if (CARRIERS_NOT_ON_GOOGLE_FLIGHTS.has(airlineCode)) {
    return {
      verified: false,
      status: 'CARRIER_NOT_ON_GOOGLE_FLIGHTS',
      airlineNotIndexed: true,
      message:
        liveOffers.length > 0
          ? `${airlineName}(${airlineCode})는 Google Flights에 직접 연동되지 않는 항공사입니다. 대신 동일 일정의 Google Flights 실시간 예약 가능 항공편 ${liveOffers.length}건을 함께 찾았습니다 (최저 ${cheapestLive.listedPrice.toLocaleString('ko-KR')}원). ${airlineName} 좌석·가격은 Aviasales 또는 공식 홈페이지에서 직접 확인하세요.`
          : `${airlineName}(${airlineCode})는 Google Flights에 직접 연동되지 않는 항공사이며, 타 항공사 직항도 검색되지 않았습니다. 항공사 공식 홈페이지 또는 Aviasales에서 매진 여부를 확인하세요.`,
      checkedAtKst,
      previousPrice,
      livePrice: cheapestLive?.listedPrice,
      googleFlightsUrl: cheapestLive?.bookingUrl,
      matchedOffer: cheapestLive ?? null,
      liveOffers,
    };
  }

  if (existingOffer) {
    state.flights = state.flights.map((f) =>
      f.id === existingOffer.id
        ? {
            ...f,
            availabilityStatus: '가격 확인 불가',
            reliability: '낮음',
            collectedAtKst: checkedAtKst,
          }
        : f
    );
  }

  return {
    verified: false,
    status: 'SOLD_OUT_OR_UNAVAILABLE',
    message:
      liveOffers.length > 0
        ? `기존 ${airlineName} 특가편은 Google Flights 실시간 조회에서 매진/미제공으로 확인되어 목록에서 제외했습니다. 대신 동일 날짜 예약 가능한 타 항공사 직항 ${liveOffers.length}건(최저 ${cheapestLive.listedPrice.toLocaleString('ko-KR')}원)을 불러왔습니다.`
        : `Google Flights 실시간 조회 결과 해당 날짜(${params.departureDate}${params.returnDate ? ` ~ ${params.returnDate}` : ''}) 직항 잔여 좌석이 없거나 매진되었습니다. 탐색 목록에서 자동 제외했습니다.`,
    checkedAtKst,
    previousPrice,
    livePrice: cheapestLive?.listedPrice,
    googleFlightsUrl: cheapestLive?.bookingUrl,
    matchedOffer: cheapestLive ?? null,
    liveOffers,
    removedOfferId: existingOffer?.id,
  };
}

async function executeScan(
  mode: '전체 탐색' | '집중 추적',
  windowDaysOverride?: number,
  options?: { suppressTelegram?: boolean; replaceAll?: boolean }
) {
  const startMs = Date.now();
  const state = loadState();
  const todayKst = getTodayKstDateString();
  const nowKst = getNowKstString();
  const minDays = Math.max(10, state.settings.minDaysUntilDeparture);
  const effectiveWindowDays = Math.max(
    30,
    windowDaysOverride ?? state.settings.searchWindowDays
  );

  // Pull real free flights from Travelpayouts when TRAVELPAYOUTS_TOKEN is set
  const liveSync = await syncLiveTravelpayoutsForState(state, mode, effectiveWindowDays, {
    replaceAll: options?.replaceAll,
  });

  const cityMap = new Map(state.cities.map((c) => [c.code, c]));
  const airlineMap = new Map(state.airlines.map((a) => [a.code, a]));
  const airportMap = new Map(state.airports.map((a) => [a.code, a]));

  const newNotifications: NotificationItem[] = [];
  const excludedSet = new Set([
    ...(state.settings.excludedCountryCodes ?? []).map((c) => c.trim().toUpperCase()),
    ...state.countries.filter((c) => !c.isActive).map((c) => c.code.trim().toUpperCase()),
  ].filter(Boolean));

  // Evaluate watchlist targets against current direct offers (>= minDays)
  for (const wl of state.watchlist) {
    if (!wl.isActive) continue;
    if (excludedSet.has(wl.countryCode.toUpperCase())) continue;
    wl.lastCheckedKst = nowKst;

    const matchingOffers = state.flights
      .filter((f) => {
        const daysOut = diffDaysKst(todayKst, f.departureDate);
        return (
          f.isDirect &&
          !excludedSet.has(f.countryCode.toUpperCase()) &&
          daysOut >= minDays &&
          daysOut <= effectiveWindowDays &&
          f.departureAirport === wl.departureAirport &&
          f.arrivalCityCode === wl.cityCode &&
          f.tripType === wl.tripType &&
          f.availabilityStatus !== '가격 확인 불가'
        );
      })
      .sort((a, b) => a.listedPrice - b.listedPrice);

    let best = matchingOffers[0];
    if (!best) continue;

    // Pre-verify unconfirmed cached offers against Google Flights when available
    if (
      isSerpApiConfigured() &&
      best.availabilityStatus !== '예약 가능 확인' &&
      !CARRIERS_NOT_ON_GOOGLE_FLIGHTS.has(best.airlineCode) &&
      best.listedPrice <= wl.targetPriceKrw
    ) {
      const verification = await verifySingleOfferLive(state, {
        offerId: best.id,
        origin: best.departureAirport,
        destination: best.arrivalAirportCode,
        departureDate: best.departureDate,
        returnDate: best.returnDepartureDate ?? best.returnArrivalDate ?? best.returnDate,
        countryCode: best.countryCode,
        cityCode: best.arrivalCityCode,
        airlineCode: best.airlineCode,
        flightNumber: best.flightNumber,
        listedPrice: best.listedPrice,
        maxReturnLookups: 1,
      }).catch(() => null);

      if (verification?.status === 'SOLD_OUT_OR_UNAVAILABLE') {
        continue;
      }
      if (verification?.verified && verification.matchedOffer) {
        best = verification.matchedOffer;
      }
    }

    const effectivePrice =
      wl.includeBaggage && !best.checkedBaggageIncluded
        ? best.listedPrice + best.checkedBaggageFee
        : best.listedPrice;

    if (effectivePrice <= wl.targetPriceKrw) {
      const depName =
        airportMap.get(wl.departureAirport)?.nameKo.replace('국제공항', '') ??
        wl.departureAirport;
      const cityName = cityMap.get(wl.cityCode)?.nameKo ?? wl.cityCode;
      const routeLabel = `${depName}(${wl.departureAirport}) → ${cityName}(${best.arrivalAirportCode})`;

      const bestRetDate = best.returnArrivalDate ?? best.returnDate ?? '';
      const alreadyAlerted = state.notifications.some(
        (n) =>
          n.routeLabel === routeLabel &&
          n.departureDate === best.departureDate &&
          (n.returnArrivalDate ?? n.returnDate ?? '') === bestRetDate &&
          n.currentPrice <= effectivePrice
      );

      if (!alreadyAlerted) {
        const baselineUsed =
          best.baselineAvgPrice > 0 ? best.baselineAvgPrice : best.listedPrice;
        const { discountRate, dealGrade } = computeDealGrade(
          effectivePrice,
          baselineUsed,
          best.sampleCount
        );
        const isActualDiscount = discountRate > 0 && effectivePrice < baselineUsed;
        const airlineName = airlineMap.get(best.airlineCode)?.nameKo ?? best.airlineCode;
        const savedChatId = state.settings.alertChannels.telegramChatId;
        const canSendTelegram =
          options?.suppressTelegram !== true &&
          state.settings.alertChannels.telegram &&
          isTelegramConfigured(savedChatId);

        const notif: NotificationItem = {
          id: `notif-${Date.now()}-${wl.id}`,
          title: isActualDiscount
            ? '[해외 항공권 특가 발견]'
            : '[관심 노선 목표가 도달]',
          routeLabel,
          departureDate: best.departureDate,
          departureTime: best.departureTime,
          arrivalDate: best.arrivalDate,
          arrivalTime: best.arrivalTime,
          returnDate: best.returnArrivalDate ?? best.returnDate,
          returnDepartureDate: best.returnDepartureDate,
          returnDepartureTime: best.returnDepartureTime,
          returnArrivalDate: best.returnArrivalDate,
          returnArrivalTime: best.returnArrivalTime,
          airlineName,
          isDirect: true,
          currentPrice: effectivePrice,
          baselinePrice: baselineUsed,
          discountRate,
          dealGrade,
          baggageText:
            wl.includeBaggage || best.checkedBaggageIncluded ? best.checkedBaggageSpec : '미포함',
          reliability: best.reliability,
          checkedTimeKst: nowKst.slice(11, 16),
          bookingUrl: best.bookingUrl,
          channel: canSendTelegram ? '텔레그램' : '웹브라우저',
          reason: '목표가격 도달',
          isRead: false,
          isTestData: best.isTestData,
          createdAtKst: nowKst,
        };
        newNotifications.push(notif);

        if (canSendTelegram) {
          const baselineSummaryLine = isActualDiscount
            ? `평소 가격: ${notif.baselinePrice.toLocaleString('ko-KR')}원 (${notif.discountRate}% 할인 / ${notif.dealGrade})`
            : `평소 가격: ${notif.baselinePrice.toLocaleString('ko-KR')}원 (기준가 대비 +${Math.abs(notif.discountRate).toFixed(1)}% · 목표가 ${wl.targetPriceKrw.toLocaleString('ko-KR')}원 이하 도달)`;
          const msg = [
            notif.title,
            formatTelegramRouteLine(notif.routeLabel, best),
            ...formatTelegramScheduleLines(best),
            `항공사: ${notif.airlineName} (직항 · ${best.availabilityStatus})`,
            `현재 가격: ${notif.currentPrice.toLocaleString('ko-KR')}원`,
            baselineSummaryLine,
            `수하물: ${notif.baggageText}`,
            `가격 신뢰도: ${notif.reliability}`,
            `확인 시간: ${notif.checkedTimeKst} KST`,
            `예약: ${notif.bookingUrl}`,
          ].join('\n');
          await sendTelegramAlert(msg, { chatId: savedChatId }).catch(() => null);
        }
      }
    }
  }

  // Evaluate S-grade / A-grade deals across active non-excluded direct routes
  const autoGrades = new Set<string>(
    state.settings.alertChannels.autoAlertGrades ?? ['S급', 'A급']
  );
  if (autoGrades.size > 0) {
    const disabledAirlines = new Set(
      state.airlines.filter((a) => !a.isMonitored).map((a) => a.code)
    );
    const latestExcludedSet = new Set([
      ...(state.settings.excludedCountryCodes ?? []).map((c) => c.trim().toUpperCase()),
      ...state.countries.filter((c) => !c.isActive).map((c) => c.code.trim().toUpperCase()),
    ].filter(Boolean));

    const enrichedPool = enrichFlights(
      state.flights.filter((f) => !latestExcludedSet.has(f.countryCode.toUpperCase())),
      state.cities,
      state.countries,
      state.airlines,
      state.creditCards,
      state.promotions,
      state.settings.requireCheckedBaggage,
      null,
      todayKst
    );

    const bestByRoute = new Map<
      string,
      {
        offer: (typeof enrichedPool)[number];
        discountRate: number;
        dealGrade: ReturnType<typeof computeDealGrade>['dealGrade'];
        usedBaseline: number;
      }
    >();

    for (const f of enrichedPool) {
      const daysOut = diffDaysKst(todayKst, f.departureDate);
      if (
        !f.isDirect ||
        latestExcludedSet.has(f.countryCode.toUpperCase()) ||
        !state.settings.selectedAirports.includes(f.departureAirport) ||
        disabledAirlines.has(f.airlineCode) ||
        daysOut < minDays ||
        daysOut > effectiveWindowDays ||
        f.availabilityStatus === '가격 확인 불가'
      ) {
        continue;
      }
      if (!autoGrades.has(f.dealGrade)) continue;

      // Sanity guards: NEVER fire an auto S/A deal alert if price >= effectiveBaseline OR >= historicalBaseline
      const usedBaseline = f.effectiveBaselinePrice;
      if (usedBaseline <= 0 || f.listedPrice >= usedBaseline || f.discountRate < 10) {
        continue;
      }
      if (f.historicalBaselinePrice > 0 && f.listedPrice >= f.historicalBaselinePrice) {
        continue;
      }

      const rKey = `${f.departureAirport}-${f.arrivalCityCode}-${f.tripType}`;
      const existing = bestByRoute.get(rKey);
      if (
        !existing ||
        f.discountRate > existing.discountRate ||
        (f.discountRate === existing.discountRate && f.listedPrice < existing.offer.listedPrice)
      ) {
        bestByRoute.set(rKey, {
          offer: f,
          discountRate: f.discountRate,
          dealGrade: f.dealGrade,
          usedBaseline,
        });
      }
    }

    const sortedCandidates = Array.from(bestByRoute.values())
      .sort((a, b) => b.discountRate - a.discountRate)
      .slice(0, 6);

    const savedChatId = state.settings.alertChannels.telegramChatId;
    const canSendTelegram =
      options?.suppressTelegram !== true &&
      state.settings.alertChannels.telegram &&
      isTelegramConfigured(savedChatId);

    let liveVerifyBudget = 3;
    for (const candidate of sortedCandidates) {
      let best: FlightOffer = candidate.offer;
      let usedBaseline = candidate.usedBaseline;
      let discountRate = candidate.discountRate;
      let dealGrade = candidate.dealGrade;
      const historicalFloor = candidate.offer.historicalBaselinePrice;

      const depName =
        airportMap.get(best.departureAirport)?.nameKo.replace('국제공항', '') ??
        best.departureAirport;
      const cityName = cityMap.get(best.arrivalCityCode)?.nameKo ?? best.arrivalCityCode;
      const routeLabel = `${depName}(${best.departureAirport}) → ${cityName}(${best.arrivalAirportCode})`;
      const bestRetDate = best.returnArrivalDate ?? best.returnDate ?? '';

      const alreadyAlerted = [...newNotifications, ...state.notifications].some(
        (n) =>
          n.routeLabel === routeLabel &&
          n.departureDate === best.departureDate &&
          (n.returnArrivalDate ?? n.returnDate ?? '') === bestRetDate &&
          n.currentPrice <= best.listedPrice
      );
      if (alreadyAlerted) continue;

      if (
        isSerpApiConfigured() &&
        liveVerifyBudget > 0 &&
        best.availabilityStatus !== '예약 가능 확인' &&
        !CARRIERS_NOT_ON_GOOGLE_FLIGHTS.has(best.airlineCode)
      ) {
        liveVerifyBudget -= 1;
        const verification = await verifySingleOfferLive(state, {
          offerId: best.id,
          origin: best.departureAirport,
          destination: best.arrivalAirportCode,
          departureDate: best.departureDate,
          returnDate: best.returnDepartureDate ?? best.returnArrivalDate ?? best.returnDate,
          countryCode: best.countryCode,
          cityCode: best.arrivalCityCode,
          airlineCode: best.airlineCode,
          flightNumber: best.flightNumber,
          listedPrice: best.listedPrice,
          maxReturnLookups: 1,
        }).catch(() => null);

        if (verification?.status === 'SOLD_OUT_OR_UNAVAILABLE') {
          continue;
        }
        if (verification?.verified && verification.matchedOffer) {
          best = verification.matchedOffer;
          // Re-verify discount against the SAME consistent baseline (never a fake 1.2x multiplier)
          if (best.listedPrice >= usedBaseline) continue;
          if (historicalFloor > 0 && best.listedPrice >= historicalFloor) continue;
          const recalc = computeDealGrade(
            best.listedPrice,
            usedBaseline,
            Math.max(best.sampleCount, 7)
          );
          discountRate = recalc.discountRate;
          dealGrade = recalc.dealGrade;
          if (!autoGrades.has(dealGrade) || discountRate < 10) continue;
        }
      }

      // Final consistency guard before creating notification
      if (usedBaseline <= 0 || best.listedPrice >= usedBaseline || discountRate <= 0) {
        continue;
      }

      const airlineName = airlineMap.get(best.airlineCode)?.nameKo ?? best.airlineCode;
      const notif: NotificationItem = {
        id: `notif-grade-${Date.now()}-${best.id}`,
        title: `[해외 항공권 ${dealGrade} 특가 발견]`,
        routeLabel,
        departureDate: best.departureDate,
        departureTime: best.departureTime,
        arrivalDate: best.arrivalDate,
        arrivalTime: best.arrivalTime,
        returnDate: best.returnArrivalDate ?? best.returnDate,
        returnDepartureDate: best.returnDepartureDate,
        returnDepartureTime: best.returnDepartureTime,
        returnArrivalDate: best.returnArrivalDate,
        returnArrivalTime: best.returnArrivalTime,
        airlineName,
        isDirect: true,
        currentPrice: best.listedPrice,
        baselinePrice: usedBaseline,
        discountRate,
        dealGrade,
        baggageText: best.checkedBaggageIncluded ? best.checkedBaggageSpec : '미포함',
        reliability: best.reliability,
        checkedTimeKst: nowKst.slice(11, 16),
        bookingUrl: best.bookingUrl,
        channel: canSendTelegram ? '텔레그램' : '웹브라우저',
        reason: 'S급·A급 특가 자동 감지',
        isRead: false,
        isTestData: best.isTestData,
        createdAtKst: nowKst,
      };
      newNotifications.push(notif);

      if (canSendTelegram) {
        const msg = [
          notif.title,
          formatTelegramRouteLine(notif.routeLabel, best),
          ...formatTelegramScheduleLines(best),
          `항공사: ${notif.airlineName} (직항 · ${best.availabilityStatus})`,
          `현재 가격: ${notif.currentPrice.toLocaleString('ko-KR')}원`,
          `평소 가격: ${notif.baselinePrice.toLocaleString('ko-KR')}원 (${notif.discountRate}% 할인 / ${notif.dealGrade})`,
          `수하물: ${notif.baggageText}`,
          `가격 신뢰도: ${notif.reliability}`,
          `확인 시간: ${notif.checkedTimeKst} KST`,
          `예약: ${notif.bookingUrl}`,
        ].join('\n');
        await sendTelegramAlert(msg, { chatId: savedChatId }).catch(() => null);
      }
    }
  }

  // Evaluate active CustomRadarRules (fixed-date & condition radars)
  const radarEnrichedPool = buildActiveEnrichedPool(state, todayKst);
  if (Array.isArray(state.customRadars)) {
    for (const radar of state.customRadars) {
      if (!radar.isActive) continue;
      const evalRes = await evaluateSingleCustomRadar(
        state,
        radar,
        radarEnrichedPool,
        nowKst,
        todayKst,
        newNotifications,
        { sendTelegram: options?.suppressTelegram !== true }
      );
      if (evalRes.notification) {
        newNotifications.push(evalRes.notification);
      }
    }
  }

  state.flights = state.flights.map((f) => ({ ...f, collectedAtKst: nowKst }));
  const baseNotifications = state.notifications.filter(
    (n) => !n.isTestData && !(n.title ?? '').includes('테스트')
  );
  state.notifications = [...newNotifications, ...baseNotifications].slice(0, 50);

  const sourceLabel = liveSync.usedLiveApi
    ? liveSync.liveOffersCount > 0
      ? `Travelpayouts 무료 API (${liveSync.liveOffersCount}건 실시간 반영)`
      : 'Travelpayouts API (결과 0건)'
    : '실시간 API 미설정 (탐색 대기)';

  const log: SearchLog = {
    id: `log-${Date.now()}`,
    mode,
    executedAtKst: nowKst,
    source: sourceLabel,
    routesScanned: liveSync.routesScanned,
    offersFound: state.flights.length,
    status: !liveSync.usedLiveApi || (liveSync.errors.length > 0 && liveSync.liveOffersCount === 0) ? '부분 성공' : '성공',
    errorMessage: liveSync.errors.length > 0 ? liveSync.errors.slice(0, 2).join(' | ') : undefined,
    durationMs: Date.now() - startMs + 50,
  };
  const baseLogs = state.searchLogs.filter((l) => !(l.source ?? '').includes('테스트'));
  state.searchLogs = [log, ...baseLogs].slice(0, 50);
  saveState(state);

  return {
    log,
    newNotifications,
    watchlist: state.watchlist,
    notifications: state.notifications,
  };
}

async function executePromoScan(options?: { verifyLiveSeats?: boolean }) {
  const startMs = Date.now();
  const state = loadState();
  const nowKst = getNowKstString();
  const todayKst = getTodayKstDateString();

  const [scanRes] = await Promise.all([
    runPromoNewsScanAndCrossVerify(state, {
      fetchExtraRoutes: true,
      maxFeedItems: 18,
    }),
    scanKoreanLccOfficialPromos(state).catch(() => null),
  ]);

  // Optional precision Google Flights check on top 2 unconfirmed verified matches
  if (options?.verifyLiveSeats && isSerpApiConfigured()) {
    let budget = 2;
    for (const item of state.promoNews) {
      if (budget <= 0) break;
      if (item.verificationStatus !== '실제 특가 확인됨' || !item.matchedBestOfferId) continue;
      const offer = state.flights.find((f) => f.id === item.matchedBestOfferId);
      if (
        !offer ||
        offer.availabilityStatus === '예약 가능 확인' ||
        CARRIERS_NOT_ON_GOOGLE_FLIGHTS.has(offer.airlineCode)
      ) {
        continue;
      }
      budget -= 1;
      const verification = await verifySingleOfferLive(state, {
        offerId: offer.id,
        origin: offer.departureAirport,
        destination: offer.arrivalAirportCode,
        departureDate: offer.departureDate,
        returnDate: offer.returnDepartureDate ?? offer.returnArrivalDate ?? offer.returnDate,
        countryCode: offer.countryCode,
        cityCode: offer.arrivalCityCode,
        airlineCode: offer.airlineCode,
        flightNumber: offer.flightNumber,
        listedPrice: offer.listedPrice,
        maxReturnLookups: 1,
      }).catch(() => null);

      if (verification?.verified && verification.matchedOffer) {
        item.matchedBestPrice = verification.matchedOffer.listedPrice;
        item.matchedBestOfferId = verification.matchedOffer.id;
        item.verificationSummary = `${item.verificationSummary} · Google Flights 좌석 확인 완료`;
      } else if (verification?.status === 'SOLD_OUT_OR_UNAVAILABLE') {
        item.verificationStatus = '해당 기간 미확인';
        item.verificationSummary =
          'Google Flights 실시간 조회 결과 해당 특가편이 매진/미제공으로 확인됨';
      }
    }
  }

  // Send alert if a newly cross-verified promo matches S/A (or autoAlertGrades)
  const newNotifications: NotificationItem[] = [];
  const autoGrades = new Set<string>(
    state.settings.alertChannels.autoAlertGrades ?? ['S급', 'A급']
  );
  const savedChatId = state.settings.alertChannels.telegramChatId;
  const canSendTelegram =
    state.settings.alertChannels.telegram && isTelegramConfigured(savedChatId);
  const cityMap = new Map(state.cities.map((c) => [c.code, c]));
  const airportMap = new Map(state.airports.map((a) => [a.code, a]));
  const airlineMap = new Map(state.airlines.map((a) => [a.code, a]));

  for (const news of state.promoNews) {
    if (news.verificationStatus !== '실제 특가 확인됨' || !news.matchedBestOfferId) continue;
    if (!news.matchedDealGrade || !autoGrades.has(news.matchedDealGrade)) continue;
    const offer = state.flights.find((f) => f.id === news.matchedBestOfferId);
    if (!offer || offer.availabilityStatus === '가격 확인 불가') continue;

    const depName =
      airportMap.get(offer.departureAirport)?.nameKo.replace('국제공항', '') ??
      offer.departureAirport;
    const cityName = cityMap.get(offer.arrivalCityCode)?.nameKo ?? offer.arrivalCityCode;
    const routeLabel = `${depName}(${offer.departureAirport}) → ${cityName}(${offer.arrivalAirportCode})`;

    const offerRetDate = offer.returnArrivalDate ?? offer.returnDate ?? '';
    const alreadyAlerted = [...newNotifications, ...state.notifications].some(
      (n) =>
        n.routeLabel === routeLabel &&
        n.departureDate === offer.departureDate &&
        (n.returnArrivalDate ?? n.returnDate ?? '') === offerRetDate &&
        n.currentPrice <= offer.listedPrice
    );
    if (alreadyAlerted) continue;

    const [enrichedBest] = enrichFlights(
      state.flights.filter(
        (f) =>
          f.departureAirport === offer.departureAirport &&
          f.arrivalCityCode === offer.arrivalCityCode &&
          f.tripType === offer.tripType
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
    const matchedEnriched = enrichedBest?.id === offer.id
      ? enrichedBest
      : enrichFlights(
          [offer],
          state.cities,
          state.countries,
          state.airlines,
          state.creditCards,
          state.promotions,
          state.settings.requireCheckedBaggage,
          null,
          todayKst
        )[0];
    const usedBaseline = matchedEnriched?.effectiveBaselinePrice ?? offer.baselineAvgPrice;
    const promoDiscountRate = matchedEnriched?.discountRate ?? 0;
    if (
      usedBaseline <= 0 ||
      offer.listedPrice >= usedBaseline ||
      promoDiscountRate < 10 ||
      (matchedEnriched &&
        matchedEnriched.historicalBaselinePrice > 0 &&
        offer.listedPrice >= matchedEnriched.historicalBaselinePrice)
    ) {
      continue;
    }

    const airlineName = airlineMap.get(offer.airlineCode)?.nameKo ?? offer.airlineCode;
    const notif: NotificationItem = {
      id: `notif-promo-${Date.now()}-${offer.id}`,
      title: `[행사 기사 연동 ${news.matchedDealGrade} 특가] ${news.airlineNameKo}`,
      routeLabel,
      departureDate: offer.departureDate,
      departureTime: offer.departureTime,
      arrivalDate: offer.arrivalDate,
      arrivalTime: offer.arrivalTime,
      returnDate: offer.returnArrivalDate ?? offer.returnDate,
      returnDepartureDate: offer.returnDepartureDate,
      returnDepartureTime: offer.returnDepartureTime,
      returnArrivalDate: offer.returnArrivalDate,
      returnArrivalTime: offer.returnArrivalTime,
      airlineName,
      isDirect: true,
      currentPrice: offer.listedPrice,
      baselinePrice: usedBaseline,
      discountRate: promoDiscountRate,
      dealGrade: news.matchedDealGrade,
      baggageText: offer.checkedBaggageIncluded ? offer.checkedBaggageSpec : '미포함',
      reliability: offer.reliability,
      checkedTimeKst: nowKst.slice(11, 16),
      bookingUrl: offer.bookingUrl,
      channel: canSendTelegram ? '텔레그램' : '웹브라우저',
      reason: '신규 S급 특가',
      isRead: false,
      isTestData: offer.isTestData,
      createdAtKst: nowKst,
    };
    newNotifications.push(notif);

    if (canSendTelegram) {
      const msg = [
        notif.title,
        `행사 기사: ${news.title} (${news.sourceName})`,
        formatTelegramRouteLine(notif.routeLabel, offer),
        ...formatTelegramScheduleLines(offer),
        `항공사: ${notif.airlineName} (직항)`,
        `현재 가격: ${notif.currentPrice.toLocaleString('ko-KR')}원 (${news.matchedDealGrade})`,
        `행사 원문: ${news.articleUrl}`,
        `예약 확인: ${notif.bookingUrl}`,
      ].join('\n');
      await sendTelegramAlert(msg, { chatId: savedChatId }).catch(() => null);
    }
    if (newNotifications.length >= 2) break;
  }

  if (newNotifications.length > 0) {
    state.notifications = [...newNotifications, ...state.notifications].slice(0, 50);
  }

  const log: SearchLog = {
    id: `log-promo-${Date.now()}`,
    mode: '프로모션 확인',
    executedAtKst: nowKst,
    source: scanRes.sourceSummary,
    routesScanned: scanRes.extractedPromosCount,
    offersFound: scanRes.verifiedMatchesCount,
    status: scanRes.fetchedArticlesCount > 0 ? '성공' : '부분 성공',
    errorMessage:
      scanRes.fetchedArticlesCount === 0
        ? '구글 뉴스 RSS 응답에서 기사를 가져오지 못했습니다.'
        : undefined,
    durationMs: Date.now() - startMs,
  };
  state.searchLogs = [log, ...state.searchLogs].slice(0, 50);
  saveState(state);

  return {
    log,
    promoNews: state.promoNews,
    promotions: state.promotions,
    lastPromoScanAtKst: state.lastPromoScanAtKst,
    newNotifications,
    fetchedArticlesCount: scanRes.fetchedArticlesCount,
    extractedPromosCount: scanRes.extractedPromosCount,
    verifiedMatchesCount: scanRes.verifiedMatchesCount,
    newlyFetchedOffersCount: scanRes.newlyFetchedOffersCount,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json());

  // Bootstrap endpoint returning all tables, settings, logs, and feasibility report
  app.get('/api/bootstrap', (_req, res) => {
    const state = loadState();
    res.json(state);
  });

  // Live Precision Direct Flight Search (SerpApi Google Flights primary, Travelpayouts fallback)
  app.post('/api/flights/live-search', async (req, res) => {
    const {
      origin,
      destination,
      departureDate,
      returnDate,
      countryCode,
      cityCode,
      provider,
      tripType,
    } = req.body as {
      origin?: 'ICN' | 'GMP' | 'CJJ' | 'PUS';
      destination?: string;
      departureDate?: string;
      returnDate?: string;
      countryCode?: string;
      cityCode?: string;
      provider?: 'auto' | 'serpapi' | 'travelpayouts';
      tripType?: TripType;
    };

    if (!origin || !destination || !departureDate || !countryCode || !cityCode) {
      res.status(400).json({ error: '출발 공항, 도착 공항, 출발 날짜는 필수 항목입니다.' });
      return;
    }

    if (!isAnyLiveFlightApiConfigured()) {
      res.status(200).json({
        mode: 'API_NOT_CONFIGURED',
        reason:
          'TRAVELPAYOUTS_TOKEN 또는 SERPAPI_KEY 환경변수가 설정되지 않았습니다.',
        offers: [],
      });
      return;
    }

    const startMs = Date.now();
    const state = loadState();
    const useSerpApi =
      provider === 'serpapi'
        ? isSerpApiConfigured()
        : provider === 'travelpayouts'
        ? false
        : isSerpApiConfigured() && /^\d{4}-\d{2}-\d{2}$/.test(departureDate);

    try {
      const liveOffers = useSerpApi
        ? await searchSerpApiGoogleFlightsDirect({
            origin,
            destination,
            departureDate,
            returnDate,
            countryCode,
            cityCode,
            minDays: Math.max(10, state.settings.minDaysUntilDeparture),
            maxReturnLookups: 3,
          })
        : await searchTravelpayoutsDirectOffers({
            origin,
            destination,
            departureMonthOrDate: departureDate.slice(0, 7),
            tripType: tripType ?? (returnDate ? 'roundtrip' : 'oneway'),
            countryCode,
            cityCode,
            minDays: Math.max(10, state.settings.minDaysUntilDeparture),
            maxDays: Math.max(180, state.settings.searchWindowDays),
          });

      const persistableOffers = liveOffers.filter((o) => hasCompleteFlightSchedule(o));
      const existingIds = new Set(persistableOffers.map((o) => o.id));
      state.flights = [
        ...persistableOffers,
        ...state.flights.filter((f) => !existingIds.has(f.id)),
      ];

      const log: SearchLog = {
        id: `log-${Date.now()}`,
        mode: '집중 추적',
        executedAtKst: getNowKstString(),
        source: useSerpApi
          ? 'SerpApi (Google Flights 실시간)'
          : 'Travelpayouts (무료 캐시 API)',
        routesScanned: 1,
        offersFound: liveOffers.length,
        status: '성공',
        durationMs: Date.now() - startMs,
      };
      state.searchLogs = [log, ...state.searchLogs].slice(0, 50);
      saveState(state);

      res.json({ mode: 'LIVE_API', count: liveOffers.length, offers: liveOffers, log });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown Flight API error';
      const log: SearchLog = {
        id: `log-${Date.now()}`,
        mode: '집중 추적',
        executedAtKst: getNowKstString(),
        source: '실시간 항공권 API (오류)',
        routesScanned: 1,
        offersFound: 0,
        status: '실패',
        errorMessage: message,
        durationMs: Date.now() - startMs,
      };
      state.searchLogs = [log, ...state.searchLogs].slice(0, 50);
      saveState(state);
      res.status(502).json({ error: message, log });
    }
  });

  // Real-time flight verification (Google Flights via SerpApi) + sold-out handling
  app.post('/api/flights/verify', async (req, res) => {
    const body = req.body as {
      offerId?: string;
      origin?: 'ICN' | 'GMP' | 'CJJ' | 'PUS';
      destination?: string;
      departureDate?: string;
      returnDate?: string;
      countryCode?: string;
      cityCode?: string;
      airlineCode?: string;
      flightNumber?: string;
      listedPrice?: number;
    };

    if (
      !body.origin ||
      !body.destination ||
      !body.departureDate ||
      !body.countryCode ||
      !body.cityCode
    ) {
      res.status(400).json({ error: '실시간 검증에 필요한 노선/날짜 정보가 부족합니다.' });
      return;
    }

    const startMs = Date.now();
    const state = loadState();
    try {
      const result = await verifySingleOfferLive(state, {
        offerId: body.offerId,
        origin: body.origin,
        destination: body.destination,
        departureDate: body.departureDate,
        returnDate: body.returnDate,
        countryCode: body.countryCode,
        cityCode: body.cityCode,
        airlineCode: body.airlineCode,
        flightNumber: body.flightNumber,
        listedPrice: body.listedPrice,
      });

      const log: SearchLog = {
        id: `log-verify-${Date.now()}`,
        mode: '집중 추적',
        executedAtKst: getNowKstString(),
        source: 'SerpApi (Google Flights 실시간 좌석 검증)',
        routesScanned: 1,
        offersFound: result.liveOffers.length,
        status: '성공',
        durationMs: Date.now() - startMs,
      };
      state.searchLogs = [log, ...state.searchLogs].slice(0, 50);
      saveState(state);
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : '실시간 검증 오류';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/flights/mark-sold-out', (req, res) => {
    const { offerId } = req.body as { offerId?: string };
    if (!offerId) {
      res.status(400).json({ error: 'offerId가 필요합니다.' });
      return;
    }
    const state = loadState();
    const nowKst = getNowKstString();
    let updated = false;
    state.flights = state.flights.map((f) => {
      if (f.id !== offerId) return f;
      updated = true;
      return {
        ...f,
        availabilityStatus: '가격 확인 불가',
        reliability: '낮음',
        collectedAtKst: nowKst,
      };
    });
    if (!updated) {
      res.status(404).json({ error: '해당 항공권을 찾을 수 없습니다.' });
      return;
    }
    saveState(state);
    res.json({ ok: true, offerId });
  });

  // Watchlist CRUD
  app.post('/api/watchlist', (req, res) => {
    const state = loadState();
    const body = req.body as Partial<WatchlistItem>;
    if (!body.departureAirport || !body.cityCode || !body.countryCode || !body.targetPriceKrw) {
      res.status(400).json({ error: '출발 공항, 도시, 국가, 목표 가격은 필수입니다.' });
      return;
    }

    if (state.watchlist.length >= state.settings.watchlistMaxCount) {
      res.status(400).json({
        error: `관심 노선은 현재 설정상 최대 ${state.settings.watchlistMaxCount}개까지 등록할 수 있습니다. 설정 화면에서 한도를 늘릴 수 있습니다.`,
      });
      return;
    }

    const city = state.cities.find((c) => c.code === body.cityCode);
    if (city && !city.directAirportsFromKr.includes(body.departureAirport)) {
      res.status(400).json({
        error: `${body.departureAirport} 출발 → ${city.nameKo}(${city.airportCode}) 직항 노선이 없습니다.`,
      });
      return;
    }

    const exists = state.watchlist.some(
      (w) =>
        w.departureAirport === body.departureAirport &&
        w.cityCode === body.cityCode &&
        w.tripType === (body.tripType ?? 'roundtrip')
    );
    if (exists) {
      res.status(409).json({ error: '이미 동일한 출발공항·도시·여정 조건이 관심 노선에 등록되어 있습니다.' });
      return;
    }

    const todayKst = getTodayKstDateString();
    const nowKst = getNowKstString();
    const item: WatchlistItem = {
      id: `wl-${Date.now()}`,
      departureAirport: body.departureAirport,
      cityCode: body.cityCode,
      countryCode: body.countryCode,
      tripType: body.tripType ?? 'roundtrip',
      includeBaggage: Boolean(body.includeBaggage),
      targetPriceKrw: Number(body.targetPriceKrw),
      dateRangeStart: body.dateRangeStart ?? addDaysKst(todayKst, Math.max(10, state.settings.minDaysUntilDeparture)),
      dateRangeEnd: body.dateRangeEnd ?? addDaysKst(todayKst, state.settings.searchWindowDays),
      createdAtKst: nowKst,
      lastCheckedKst: nowKst,
      isActive: true,
    };

    state.watchlist = [item, ...state.watchlist];
    saveState(state);
    res.status(201).json(item);
  });

  app.post('/api/watchlist/batch', (req, res) => {
    const state = loadState();
    const body = req.body as {
      items?: Array<Partial<WatchlistItem>>;
      autoExpandLimit?: boolean;
    };
    const items = Array.isArray(body.items) ? body.items : [];
    if (items.length === 0) {
      res.status(400).json({ error: '등록할 관심 노선을 최소 1개 이상 선택하세요.' });
      return;
    }

    const cityMap = new Map(state.cities.map((c) => [c.code, c]));
    const todayKst = getTodayKstDateString();
    const nowKst = getNowKstString();

    const toCreate: WatchlistItem[] = [];
    let skippedDuplicates = 0;
    let skippedNonDirect = 0;

    for (const raw of items) {
      if (!raw.departureAirport || !raw.cityCode || !raw.countryCode || !raw.targetPriceKrw) {
        continue;
      }
      const tripType: TripType = raw.tripType === 'oneway' ? 'oneway' : 'roundtrip';
      const city = cityMap.get(raw.cityCode);
      if (city && !city.directAirportsFromKr.includes(raw.departureAirport)) {
        skippedNonDirect += 1;
        continue;
      }
      const alreadyExists =
        state.watchlist.some(
          (w) =>
            w.departureAirport === raw.departureAirport &&
            w.cityCode === raw.cityCode &&
            w.tripType === tripType
        ) ||
        toCreate.some(
          (w) =>
            w.departureAirport === raw.departureAirport &&
            w.cityCode === raw.cityCode &&
            w.tripType === tripType
        );
      if (alreadyExists) {
        skippedDuplicates += 1;
        continue;
      }

      toCreate.push({
        id: `wl-${Date.now()}-${toCreate.length}-${raw.departureAirport}-${raw.cityCode}`,
        departureAirport: raw.departureAirport,
        cityCode: raw.cityCode,
        countryCode: raw.countryCode,
        tripType,
        includeBaggage: Boolean(raw.includeBaggage),
        targetPriceKrw: Math.max(30000, Number(raw.targetPriceKrw)),
        dateRangeStart:
          raw.dateRangeStart ??
          addDaysKst(todayKst, Math.max(10, state.settings.minDaysUntilDeparture)),
        dateRangeEnd: raw.dateRangeEnd ?? addDaysKst(todayKst, state.settings.searchWindowDays),
        createdAtKst: nowKst,
        lastCheckedKst: nowKst,
        isActive: true,
      });
    }

    if (toCreate.length === 0) {
      res.status(409).json({
        error:
          skippedDuplicates > 0
            ? '선택한 유효 직항 노선이 모두 이미 관심 노선에 등록되어 있습니다.'
            : '등록 가능한 유효 직항 노선이 없습니다.',
      });
      return;
    }

    const totalAfter = state.watchlist.length + toCreate.length;
    if (totalAfter > state.settings.watchlistMaxCount) {
      if (body.autoExpandLimit) {
        state.settings.watchlistMaxCount = Math.min(50, totalAfter);
        if (totalAfter > 50) {
          res.status(400).json({
            error: '관심 노선은 시스템 상한(50개)을 초과할 수 없습니다. 일부 노선을 해제 후 등록하세요.',
          });
          return;
        }
      } else {
        res.status(400).json({
          error: `선택한 ${toCreate.length}건을 추가하면 최대 등록 수(${state.settings.watchlistMaxCount}개)를 초과합니다. 한도를 ${Math.min(50, totalAfter)}개로 늘리거나 일부를 해제하세요.`,
        });
        return;
      }
    }

    state.watchlist = [...toCreate, ...state.watchlist];
    saveState(state);
    res.status(201).json({
      created: toCreate,
      skippedDuplicates,
      skippedNonDirect,
      watchlistMaxCount: state.settings.watchlistMaxCount,
    });
  });

  app.patch('/api/watchlist/:id', (req, res) => {
    const state = loadState();
    const idx = state.watchlist.findIndex((w) => w.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: '관심 노선을 찾을 수 없습니다.' });
      return;
    }
    const patch = req.body as Partial<WatchlistItem>;
    state.watchlist[idx] = {
      ...state.watchlist[idx],
      ...patch,
      lastCheckedKst: getNowKstString(),
    };
    saveState(state);
    res.json(state.watchlist[idx]);
  });

  app.delete('/api/watchlist/:id', (req, res) => {
    const state = loadState();
    state.watchlist = state.watchlist.filter((w) => w.id !== req.params.id);
    saveState(state);
    res.json({ ok: true });
  });

  app.delete('/api/watchlist', (_req, res) => {
    const state = loadState();
    state.watchlist = [];
    saveState(state);
    res.json({ ok: true });
  });

  app.put('/api/watchlist', (req, res) => {
    const state = loadState();
    const body = req.body as { items?: WatchlistItem[]; watchlistMaxCount?: number };
    const items = Array.isArray(body.items) ? body.items : [];
    state.watchlist = items.slice(0, 50);
    const requestedMax =
      typeof body.watchlistMaxCount === 'number' && Number.isFinite(body.watchlistMaxCount)
        ? Math.min(50, Math.max(1, Math.round(body.watchlistMaxCount)))
        : state.settings.watchlistMaxCount;
    state.settings.watchlistMaxCount = Math.min(
      50,
      Math.max(requestedMax, state.watchlist.length)
    );
    saveState(state);
    res.json({ watchlist: state.watchlist, watchlistMaxCount: state.settings.watchlistMaxCount });
  });

  // Custom Radars CRUD + On-Demand Check (Stage 1 & Stage 4)
  app.post('/api/radars', (req, res) => {
    const state = loadState();
    const body = req.body as Partial<CustomRadarRule>;
    if (!body.name || !body.targetPriceKrw) {
      res.status(400).json({ error: '레이더 이름과 목표 가격은 필수입니다.' });
      return;
    }

    const mode = body.mode === 'fixed_date' ? 'fixed_date' : 'condition';
    const minDate = addDaysKst(
      getTodayKstDateString(),
      Math.max(10, state.settings.minDaysUntilDeparture)
    );
    if (mode === 'fixed_date') {
      if (!body.fixedDepartureDate) {
        res.status(400).json({ error: '고정 일정 추적에는 출발 날짜가 필요합니다.' });
        return;
      }
      if (body.fixedDepartureDate < minDate) {
        res.status(400).json({
          error: `최소 출발 잔여일 설정에 따라 ${minDate} 이후 출발 일정만 추적할 수 있습니다.`,
        });
        return;
      }
    }

    const todayKst = getTodayKstDateString();
    const nowKst = getNowKstString();
    const rule: CustomRadarRule = {
      id: `radar-${Date.now()}`,
      name: body.name.trim(),
      mode,
      origins: Array.isArray(body.origins) && body.origins.length > 0 ? body.origins : ['ICN', 'GMP', 'CJJ', 'PUS'],
      countryCodes: Array.isArray(body.countryCodes) ? body.countryCodes.map((c) => c.toUpperCase()) : [],
      cityCodes: Array.isArray(body.cityCodes) ? body.cityCodes : [],
      tripType: body.tripType === 'oneway' ? 'oneway' : 'roundtrip',
      fixedDepartureDate: body.fixedDepartureDate,
      fixedReturnDate: body.fixedReturnDate,
      dateWindowStart: body.dateWindowStart,
      dateWindowEnd: body.dateWindowEnd,
      departureWeekdays: Array.isArray(body.departureWeekdays) ? body.departureWeekdays : undefined,
      minTripDays: typeof body.minTripDays === 'number' ? body.minTripDays : undefined,
      maxTripDays: typeof body.maxTripDays === 'number' ? body.maxTripDays : undefined,
      primeTimeOnly: Boolean(body.primeTimeOnly),
      maxAnnualLeaveDays:
        typeof body.maxAnnualLeaveDays === 'number' ? body.maxAnnualLeaveDays : undefined,
      includeBaggage: Boolean(body.includeBaggage),
      targetPriceKrw: Math.max(30000, Number(body.targetPriceKrw)),
      isActive: body.isActive ?? true,
      createdAtKst: nowKst,
      lastCheckedKst: nowKst,
      priceHistory: [],
    };

    const enrichedPool = buildActiveEnrichedPool(state, todayKst);
    const best = findBestOfferForRadar(
      enrichedPool,
      rule,
      Math.max(10, state.settings.minDaysUntilDeparture)
    );
    if (best) {
      const eff = getRadarEffectivePrice(best, rule.includeBaggage);
      recordRadarPricePoint(rule, todayKst, eff, best.dataSource);
      const sched = getFlightScheduleDisplay(best);
      rule.lastMatchedOfferId = best.id;
      rule.lastMatchedPriceKrw = eff;
      rule.lastMatchedSummary = `${best.departureAirport}→${best.cityNameKo} · 가는편 ${sched.outboundSummary}${
        sched.isRoundtrip && sched.returnSummary ? ` · 귀국 ${sched.returnSummary}` : ''
      } · ${best.airlineNameKo} · ${best.scheduleLabel} · 연차 ${best.requiredAnnualLeaveDays}일`;
    }

    state.customRadars = [rule, ...(state.customRadars ?? [])].slice(0, 30);
    saveState(state);
    res.status(201).json(rule);
  });

  app.patch('/api/radars/:id', (req, res) => {
    const state = loadState();
    const list = state.customRadars ?? [];
    const idx = list.findIndex((r) => r.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: '맞춤 레이더를 찾을 수 없습니다.' });
      return;
    }
    const patch = req.body as Partial<CustomRadarRule>;
    list[idx] = {
      ...list[idx],
      ...patch,
      lastCheckedKst: getNowKstString(),
    };
    state.customRadars = list;
    saveState(state);
    res.json(list[idx]);
  });

  app.delete('/api/radars/:id', (req, res) => {
    const state = loadState();
    state.customRadars = (state.customRadars ?? []).filter((r) => r.id !== req.params.id);
    saveState(state);
    res.json({ ok: true });
  });

  app.put('/api/radars', (req, res) => {
    const state = loadState();
    const items = Array.isArray(req.body?.items) ? (req.body.items as CustomRadarRule[]) : [];
    state.customRadars = items.slice(0, 30);
    saveState(state);
    res.json({ customRadars: state.customRadars });
  });

  app.post('/api/radars/:id/check-now', async (req, res) => {
    const state = loadState();
    const list = state.customRadars ?? [];
    const radar = list.find((r) => r.id === req.params.id);
    if (!radar) {
      res.status(404).json({ error: '맞춤 레이더를 찾을 수 없습니다.' });
      return;
    }

    const todayKst = getTodayKstDateString();
    const nowKst = getNowKstString();
    const minDays = Math.max(10, state.settings.minDaysUntilDeparture);
    const body = (req.body ?? {}) as { liveVerify?: boolean; suppressTelegram?: boolean };

    // Optional live Google Flights query for fixed-date single-city radar
    if (
      body.liveVerify !== false &&
      radar.mode === 'fixed_date' &&
      radar.fixedDepartureDate &&
      diffDaysKst(todayKst, radar.fixedDepartureDate) >= minDays &&
      radar.origins.length > 0 &&
      radar.cityCodes.length > 0 &&
      isSerpApiConfigured()
    ) {
      const origin = radar.origins[0];
      const city = state.cities.find((c) => c.code === radar.cityCodes[0]);
      if (city) {
        const liveOffers = await searchSerpApiGoogleFlightsDirect({
          origin,
          destination: city.airportCode,
          departureDate: radar.fixedDepartureDate,
          returnDate: radar.tripType === 'roundtrip' ? radar.fixedReturnDate : undefined,
          countryCode: city.countryCode,
          cityCode: city.code,
          minDays,
          maxReturnLookups: 3,
        }).catch(() => []);
        const persistable = liveOffers.filter((o) => hasCompleteFlightSchedule(o));
        if (persistable.length > 0) {
          const existingIds = new Set(persistable.map((o) => o.id));
          state.flights = [
            ...persistable,
            ...state.flights.filter((f) => !existingIds.has(f.id)),
          ];
        }
      }
    }

    const enrichedPool = buildActiveEnrichedPool(state, todayKst);
    const evalRes = await evaluateSingleCustomRadar(
      state,
      radar,
      enrichedPool,
      nowKst,
      todayKst,
      [],
      { sendTelegram: !body.suppressTelegram }
    );

    if (evalRes.notification) {
      state.notifications = [evalRes.notification, ...state.notifications].slice(0, 50);
    }
    saveState(state);

    res.json({
      radar,
      matchedOffer: evalRes.matchedOffer,
      notification: evalRes.notification,
    });
  });

  // Airline Promotions & RSS News Cross-Verification
  app.post('/api/promotions/scan', async (req, res) => {
    const body = (req.body ?? {}) as { verifyLiveSeats?: boolean };
    try {
      const result = await executePromoScan({
        verifyLiveSeats: Boolean(body.verifyLiveSeats),
      });
      res.json(result);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : '프로모션 기사 수집 중 오류가 발생했습니다.',
      });
    }
  });

  // Korean 7 LCC Official Promo Page Direct Monitor (Stage 2)
  app.post('/api/promotions/lcc-scan', async (_req, res) => {
    const startMs = Date.now();
    const state = loadState();
    try {
      const result = await scanKoreanLccOfficialPromos(state);
      const log: SearchLog = {
        id: `log-lcc-${Date.now()}`,
        mode: '프로모션 확인',
        executedAtKst: result.checkedAtKst,
        source: `국내 7대 LCC 공홈 모니터 (직접 ${result.directCount} · 기사연동 ${result.fallbackCount})`,
        routesScanned: result.feeds.length,
        offersFound: result.feeds.reduce((sum, f) => sum + f.matchedOffersCount, 0),
        status: result.directCount + result.fallbackCount > 0 ? '성공' : '부분 성공',
        durationMs: Date.now() - startMs,
      };
      state.searchLogs = [log, ...state.searchLogs].slice(0, 50);
      saveState(state);
      res.json({ ...result, log });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'LCC 공식 프로모션 점검 중 오류가 발생했습니다.',
      });
    }
  });

  app.post('/api/promotions', (req, res) => {
    const state = loadState();
    const body = req.body as Partial<Promotion>;
    if (!body.airlineCode || !body.title) {
      res.status(400).json({ error: '항공사 코드와 프로모션 제목을 입력하세요.' });
      return;
    }
    const todayKst = getTodayKstDateString();
    const created: Promotion = {
      id: `promo-${Date.now()}`,
      airlineCode: body.airlineCode.toUpperCase(),
      title: body.title.trim(),
      category: body.category ?? '단기 프로모션',
      discountText: body.discountText?.trim() || '공식 프로모션 확인 필요',
      couponAmountKrw: Math.max(0, Number(body.couponAmountKrw ?? 0)),
      applicableRoutes: body.applicableRoutes?.length ? body.applicableRoutes : ['ALL'],
      applicableChannel: body.applicableChannel ?? '웹/앱 공통',
      validFrom: body.validFrom || todayKst,
      validUntil: body.validUntil || addDaysKst(todayKst, 30),
      travelPeriod: body.travelPeriod || '출발 10일 이후',
      isVerifiedOnFare: Boolean(body.isVerifiedOnFare),
      officialUrl: body.officialUrl?.trim() || 'https://www.koreanair.com',
      notes: body.notes?.trim() || '사용자 직접 등록 프로모션',
      sourceType: 'manual',
    };
    state.promotions = [created, ...state.promotions];
    saveState(state);
    res.status(201).json(created);
  });

  app.patch('/api/promotions/:id', (req, res) => {
    const state = loadState();
    const idx = state.promotions.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: '프로모션을 찾을 수 없습니다.' });
      return;
    }
    state.promotions[idx] = { ...state.promotions[idx], ...(req.body as Partial<Promotion>) };
    saveState(state);
    res.json(state.promotions[idx]);
  });

  app.delete('/api/promotions/:id', (req, res) => {
    const state = loadState();
    state.promotions = state.promotions.filter((p) => p.id !== req.params.id);
    saveState(state);
    res.json({ ok: true });
  });

  // Credit Card CRUD (simplified owned-card registration + automatic benefit lookup)
  app.post('/api/cards', (req, res) => {
    const state = loadState();
    const body = req.body as Partial<CreditCard>;
    if (!body.issuer || !body.productName) {
      res.status(400).json({ error: '카드사와 카드 상품명을 입력하세요.' });
      return;
    }
    const issuer = body.issuer.trim();
    const productName = body.productName.trim();
    const partnerPromo = state.promotions.find((p) => {
      const issuers = p.applicableCardIssuers ?? [];
      return issuers.includes(issuer) || p.title.includes(issuer) || p.notes.includes(issuer);
    });
    const pctMatch = partnerPromo?.discountText.match(/(\d{1,2})\s*%/);
    const capMatch = partnerPromo?.discountText.match(/최대\s*([\d,]+)\s*원/);
    const minMatch = partnerPromo?.discountText.match(/([\d,]+)\s*원\s*이상|(\d{1,2})만원\s*이상/);
    const derivedMinSpend = minMatch
      ? minMatch[2]
        ? Number(minMatch[2]) * 10000
        : Number(minMatch[1].replace(/,/g, ''))
      : 0;

    const newCard: CreditCard = {
      id: `card-${Date.now()}`,
      issuer,
      productName,
      discountRatePercent:
        body.discountRatePercent !== undefined
          ? Number(body.discountRatePercent)
          : pctMatch
          ? Number(pctMatch[1])
          : 0,
      discountCapKrw:
        body.discountCapKrw !== undefined
          ? Number(body.discountCapKrw)
          : capMatch
          ? Number(capMatch[1].replace(/,/g, ''))
          : 0,
      minSpendKrw:
        body.minSpendKrw !== undefined
          ? Number(body.minSpendKrw)
          : derivedMinSpend,
      applicableAirlines: body.applicableAirlines?.length
        ? body.applicableAirlines
        : partnerPromo && partnerPromo.airlineCode !== 'ALL'
        ? partnerPromo.airlineCode.split(',').map((s) => s.trim()).filter(Boolean)
        : ['ALL'],
      applicableChannel:
        body.applicableChannel ?? (partnerPromo ? partnerPromo.applicableChannel : '항공사 공식 홈페이지/앱'),
      prevMonthReqMet: body.prevMonthReqMet ?? false,
      prevMonthReqText:
        body.prevMonthReqText ??
        (partnerPromo ? '할인 가능 여부 체크 필요 (전월 실적/응모 조건)' : '현재 확인된 프로모션 없음'),
      promoPeriod:
        body.promoPeriod ?? (partnerPromo ? `${partnerPromo.validFrom} ~ ${partnerPromo.validUntil}` : '-'),
      discountMethod: body.discountMethod ?? '청구할인',
      isVerified: body.isVerified ?? Boolean(partnerPromo?.isVerifiedOnFare),
      isActive: body.isActive ?? true,
      paymentNotes:
        body.paymentNotes ??
        (partnerPromo ? partnerPromo.notes : '보유 카드로 등록됨 · 카드사 제휴 혜택 감지 시 자동 연결됩니다.'),
    };
    state.creditCards = [...state.creditCards, newCard];
    saveState(state);
    res.status(201).json(newCard);
  });

  app.patch('/api/cards/:id', (req, res) => {
    const state = loadState();
    const idx = state.creditCards.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: '카드를 찾을 수 없습니다.' });
      return;
    }
    state.creditCards[idx] = { ...state.creditCards[idx], ...(req.body as Partial<CreditCard>) };
    saveState(state);
    res.json(state.creditCards[idx]);
  });

  app.delete('/api/cards/:id', (req, res) => {
    const state = loadState();
    state.creditCards = state.creditCards.filter((c) => c.id !== req.params.id);
    saveState(state);
    res.json({ ok: true });
  });

  // Countries & Airlines management (Section 3-1 & 8)
  app.post('/api/countries', (req, res) => {
    const state = loadState();
    const { code, nameKo, region } = req.body as { code?: string; nameKo?: string; region?: string };
    if (!code || !nameKo) {
      res.status(400).json({ error: '국가 코드와 국가명을 입력하세요.' });
      return;
    }
    const upper = code.trim().toUpperCase();
    const existing = state.countries.find((c) => c.code === upper);
    if (existing) {
      existing.nameKo = nameKo;
      existing.region = region ?? existing.region;
      existing.isActive = true;
      state.settings.excludedCountryCodes = (state.settings.excludedCountryCodes ?? []).filter(
        (c) => c !== upper
      );
      saveState(state);
      res.json(existing);
      return;
    }
    const created = { code: upper, nameKo, region: region ?? '기타 직항 국가', isActive: true };
    state.countries.push(created);
    state.settings.excludedCountryCodes = (state.settings.excludedCountryCodes ?? []).filter(
      (c) => c !== upper
    );
    saveState(state);
    res.status(201).json(created);
  });

  app.patch('/api/countries/:code', (req, res) => {
    const state = loadState();
    const upper = req.params.code.trim().toUpperCase();
    const target = state.countries.find((c) => c.code.toUpperCase() === upper);
    if (!target) {
      res.status(404).json({ error: '국가를 찾을 수 없습니다.' });
      return;
    }
    Object.assign(target, req.body);
    if (typeof (req.body as { isActive?: boolean }).isActive === 'boolean') {
      const nextExcluded = new Set(
        (state.settings.excludedCountryCodes ?? []).map((c) => c.toUpperCase())
      );
      if (target.isActive) {
        nextExcluded.delete(upper);
      } else {
        nextExcluded.add(upper);
      }
      state.settings.excludedCountryCodes = Array.from(nextExcluded);
    }
    saveState(state);
    res.json(target);
  });

  app.post('/api/airlines', (req, res) => {
    const state = loadState();
    const { code, nameKo, type, officialUrl } = req.body as {
      code?: string;
      nameKo?: string;
      type?: 'FSC' | 'LCC';
      officialUrl?: string;
    };
    if (!code || !nameKo) {
      res.status(400).json({ error: '항공사 코드와 항공사명을 입력하세요.' });
      return;
    }
    const upper = code.toUpperCase();
    const created = {
      code: upper,
      nameKo,
      type: type ?? 'LCC',
      officialUrl: officialUrl || 'https://www.koreanair.com',
      isMonitored: true,
      supportsEasyPay: ['신용카드'],
      appOnlyDiscount: false,
    };
    state.airlines.push(created);
    saveState(state);
    res.status(201).json(created);
  });

  app.patch('/api/airlines/:code', (req, res) => {
    const state = loadState();
    const target = state.airlines.find((a) => a.code === req.params.code);
    if (!target) {
      res.status(404).json({ error: '항공사를 찾을 수 없습니다.' });
      return;
    }
    Object.assign(target, req.body);
    saveState(state);
    res.json(target);
  });

  // User Settings
  app.patch('/api/settings', (req, res) => {
    const state = loadState();
    const patch = req.body as Partial<typeof state.settings>;
    // Enforce minimum 10 days rule
    const minDays = Math.max(10, Number(patch.minDaysUntilDeparture ?? state.settings.minDaysUntilDeparture));
    const watchlistMaxCount = Math.min(
      50,
      Math.max(1, Number(patch.watchlistMaxCount ?? state.settings.watchlistMaxCount))
    );
    const normalizedExcluded = Array.isArray(patch.excludedCountryCodes)
      ? Array.from(
          new Set(
            patch.excludedCountryCodes
              .map((c) => String(c).trim().toUpperCase())
              .filter(Boolean)
          )
        )
      : state.settings.excludedCountryCodes;

    const rawWindow = Number(patch.searchWindowDays ?? state.settings.searchWindowDays);
    const searchWindowDays: 30 | 60 | 90 | 180 =
      rawWindow === 30 || rawWindow === 60 || rawWindow === 90 || rawWindow === 180
        ? rawWindow
        : state.settings.searchWindowDays;

    state.settings = {
      ...state.settings,
      ...patch,
      searchWindowDays,
      excludedCountryCodes: normalizedExcluded,
      minDaysUntilDeparture: minDays,
      watchlistMaxCount,
      alertChannels: patch.alertChannels
        ? {
            ...state.settings.alertChannels,
            ...patch.alertChannels,
            telegramChatId:
              patch.alertChannels.telegramChatId !== undefined
                ? patch.alertChannels.telegramChatId.trim()
                : state.settings.alertChannels.telegramChatId,
            autoAlertGrades: Array.isArray(patch.alertChannels.autoAlertGrades)
              ? patch.alertChannels.autoAlertGrades
              : state.settings.alertChannels.autoAlertGrades ?? ['S급', 'A급'],
          }
        : state.settings.alertChannels,
      scanSchedules: patch.scanSchedules
        ? { ...state.settings.scanSchedules, ...patch.scanSchedules }
        : state.settings.scanSchedules,
    };

    if (Array.isArray(patch.excludedCountryCodes)) {
      const excludedSet = new Set(normalizedExcluded);
      state.countries = state.countries.map((c) => ({
        ...c,
        isActive: !excludedSet.has(c.code.toUpperCase()),
      }));
    }

    saveState(state);
    res.json(state.settings);
  });

  // Run automated scan & target-price notification evaluation (with duplicate suppression)
  app.post('/api/search/run', async (req, res) => {
    const mode = (req.body?.mode as '전체 탐색' | '집중 추적') ?? '집중 추적';
    const rawWindow = Number(req.body?.windowDays);
    const windowDaysOverride = [30, 60, 90, 180].includes(rawWindow) ? rawWindow : undefined;
    const suppressTelegram = Boolean(req.body?.suppressTelegram);
    const replaceAll = Boolean(req.body?.replaceAll);
    const result = await executeScan(mode, windowDaysOverride, {
      suppressTelegram,
      replaceAll,
    });
    res.json(result);
  });

  app.post('/api/notifications/:id/read', (req, res) => {
    const state = loadState();
    const target = state.notifications.find((n) => n.id === req.params.id);
    if (target) {
      target.isRead = true;
      saveState(state);
    }
    res.json({ ok: true });
  });

  app.post('/api/notifications/read-all', (_req, res) => {
    const state = loadState();
    state.notifications = state.notifications.map((n) => ({ ...n, isRead: true }));
    saveState(state);
    res.json({ ok: true });
  });

  app.post('/api/notifications/telegram-discover', async (req, res) => {
    const { botToken } = req.body as { botToken?: string };
    const result = await discoverTelegramChats(botToken);
    res.json(result);
  });

  app.post('/api/notifications/telegram-test', async (req, res) => {
    const state = loadState();
    const { chatId, botToken } = req.body as { chatId?: string; botToken?: string };
    const effectiveChatId = chatId?.trim() || state.settings.alertChannels.telegramChatId?.trim() || process.env.TELEGRAM_CHAT_ID || '';

    const todayKst = getTodayKstDateString();
    const nowKst = getNowKstString();
    const minDays = Math.max(10, state.settings.minDaysUntilDeparture);
    const excludedSet = new Set(state.settings.excludedCountryCodes ?? []);

    const cityMap = new Map(state.cities.map((c) => [c.code, c]));
    const airlineMap = new Map(state.airlines.map((a) => [a.code, a]));
    const airportMap = new Map(state.airports.map((a) => [a.code, a]));

    const bestCandidates = state.flights.filter((f) => {
      const daysOut = diffDaysKst(todayKst, f.departureDate);
      return (
        f.isDirect &&
        !excludedSet.has(f.countryCode) &&
        daysOut >= minDays &&
        f.tripType === 'roundtrip'
      );
    });
    const discountedCandidates = bestCandidates.filter(
      (f) => f.baselineAvgPrice > 0 && f.listedPrice < f.baselineAvgPrice
    );
    const best = (discountedCandidates.length > 0 ? discountedCandidates : bestCandidates).sort(
      (a, b) => a.listedPrice - b.listedPrice
    )[0];

    if (!best) {
      res.json({
        sent: false,
        reason: '탐색된 실시간 항공권 데이터가 없습니다. 먼저 전체 탐색 실행을 진행하세요.',
        previewText: '',
        chatId: effectiveChatId,
        serverTokenConfigured: Boolean(process.env.TELEGRAM_BOT_TOKEN),
      });
      return;
    }

    const depName =
      airportMap.get(best.departureAirport)?.nameKo.replace('국제공항', '') ?? best.departureAirport;
    const cityName = cityMap.get(best.arrivalCityCode)?.nameKo ?? best.arrivalCityCode;
    const airlineName = airlineMap.get(best.airlineCode)?.nameKo ?? best.airlineCode;
    const routeLabel = `${depName}(${best.departureAirport}) → ${cityName}(${best.arrivalAirportCode})`;
    const { discountRate, dealGrade } = computeDealGrade(
      best.listedPrice,
      best.baselineAvgPrice,
      best.sampleCount
    );

    const previewRetDate = best.returnArrivalDate ?? best.returnDate;

    const previewLines = [
      '[해외 항공권 특가 발견 · 텔레그램 연동 테스트]',
      '',
      formatTelegramRouteLine(routeLabel, best),
      ...formatTelegramScheduleLines(best),
      `항공사: ${airlineName}`,
      `항공편: 직항`,
      `현재 가격: ${best.listedPrice.toLocaleString('ko-KR')}원`,
      `평소 가격: ${best.baselineAvgPrice > 0 ? `${best.baselineAvgPrice.toLocaleString('ko-KR')}원` : '데이터 수집 중'}`,
      `할인율: ${discountRate}%`,
      `특가 등급: ${dealGrade}`,
      `수하물: ${best.checkedBaggageSpec}`,
      `가격 신뢰도: ${best.reliability}`,
      `확인 시간: ${nowKst.slice(11, 16)} KST`,
      '',
      `예약 페이지 바로가기: ${best.bookingUrl}`,
    ];
    const previewText = previewLines.join('\n');

    const result = await sendTelegramAlert(previewText, {
      botToken,
      chatId: effectiveChatId,
    });

    if (result.sent) {
      const notif: NotificationItem = {
        id: `notif-tg-test-${Date.now()}`,
        title: '[해외 항공권 특가 발견 · 텔레그램 연동 테스트]',
        routeLabel,
        departureDate: best.departureDate,
        departureTime: best.departureTime,
        arrivalDate: best.arrivalDate,
        arrivalTime: best.arrivalTime,
        returnDate: previewRetDate,
        returnDepartureDate: best.returnDepartureDate,
        returnDepartureTime: best.returnDepartureTime,
        returnArrivalDate: best.returnArrivalDate,
        returnArrivalTime: best.returnArrivalTime,
        airlineName,
        isDirect: true,
        currentPrice: best.listedPrice,
        baselinePrice: best.baselineAvgPrice,
        discountRate,
        dealGrade,
        baggageText: best.checkedBaggageSpec,
        reliability: best.reliability,
        checkedTimeKst: nowKst.slice(11, 16),
        bookingUrl: best.bookingUrl,
        channel: '텔레그램',
        reason: '목표가격 도달',
        isRead: false,
        isTestData: false,
        createdAtKst: nowKst,
      };
      state.notifications = [notif, ...state.notifications].slice(0, 50);
      saveState(state);
    }

    res.json({
      sent: result.sent,
      reason: result.reason,
      previewText,
      chatId: effectiveChatId,
      serverTokenConfigured: Boolean(process.env.TELEGRAM_BOT_TOKEN),
    });
  });

  app.post('/api/reset-seed', (_req, res) => {
    const fresh = resetStateToSeed();
    res.json(fresh);
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT ?? 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`AirRadar KR server running at http://localhost:${port}`);
  });

  // Twice-daily automatic KST scheduler (09:00 KST & 21:00 KST), watchlist interval, & promo news feed scan
  let lastAutoSlotKey = '';
  let lastWatchlistSlotKey = '';
  let lastPromoSlotKey = '';
  setInterval(async () => {
    const state = loadState();
    const nowKst = getNowKstString(); // YYYY-MM-DD HH:mm KST
    const datePart = nowKst.slice(0, 10);
    const hourPart = Number(nowKst.slice(11, 13));
    const minPart = Number(nowKst.slice(14, 16));

    // Scheduled promo news RSS + cross-verification scan (e.g. 10:00, 18:00 KST)
    const promoPerDay = state.settings.scanSchedules.promoChecksPerDay ?? 2;
    if (promoPerDay > 0) {
      const promoHours =
        promoPerDay >= 4 ? [4, 10, 16, 22] : promoPerDay === 2 ? [10, 18] : [10];
      if (promoHours.includes(hourPart) && minPart <= 5) {
        const promoSlotKey = `${datePart}-${hourPart}`;
        if (promoSlotKey !== lastPromoSlotKey) {
          lastPromoSlotKey = promoSlotKey;
          await executePromoScan({ verifyLiveSeats: false }).catch((err) =>
            console.error('[scheduler] Auto promo scan error:', err)
          );
          return;
        }
      }
    }

    if (!isTravelpayoutsConfigured()) return;

    const perDay = state.settings.scanSchedules.fullExplorePerDay;
    if (perDay > 0) {
      const targetHours =
        perDay >= 4 ? [3, 9, 15, 21] : perDay === 2 ? [9, 21] : [9];
      if (targetHours.includes(hourPart) && minPart <= 5) {
        const slotKey = `${datePart}-${hourPart}`;
        if (slotKey !== lastAutoSlotKey) {
          lastAutoSlotKey = slotKey;
          await executeScan('전체 탐색').catch((err) =>
            console.error('[scheduler] Auto full scan error:', err)
          );
          return;
        }
      }
    }

    const intervalHours = Math.max(1, state.settings.scanSchedules.watchlistIntervalHours || 2);
    if (hourPart % intervalHours === 0 && minPart <= 5) {
      const wlSlotKey = `${datePart}-${hourPart}`;
      if (wlSlotKey !== lastWatchlistSlotKey && wlSlotKey !== lastAutoSlotKey) {
        lastWatchlistSlotKey = wlSlotKey;
        await executeScan('집중 추적').catch((err) =>
          console.error('[scheduler] Auto watchlist scan error:', err)
        );
      }
    }
  }, 60_000);
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
