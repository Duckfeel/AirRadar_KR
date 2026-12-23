import fs from 'fs';
import path from 'path';
import { BootstrapPayload, FlightOffer } from '../src/types/flight';
import { addDaysKst, getTodayKstDateString } from '../src/utils/flightCalc';
import {
  isAnyLiveFlightApiConfigured,
  isSerpApiConfigured,
  isTravelpayoutsConfigured,
} from './flightProvider';
import { isTelegramConfigured } from './telegram';
import { FEASIBILITY_REPORT } from './feasibility';
import {
  LEGACY_SEED_CARD_IDS,
  LEGACY_SEED_PROMOTION_IDS,
  LEGACY_SEED_RADAR_IDS,
  LEGACY_SEED_WATCHLIST_IDS,
  createInitialBootstrapPayload,
} from './seedData';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STATE_FILE = path.join(DATA_DIR, 'airradar-state.json');

let memoryState: BootstrapPayload | null = null;

function ensureUniqueFlightIds(flights: FlightOffer[]): {
  items: FlightOffer[];
  changed: boolean;
} {
  const used = new Set<string>();
  let changed = false;
  const items = flights.map((f, idx) => {
    let candidate = f.id;
    if (used.has(candidate)) {
      changed = true;
      const retTag = f.returnArrivalDate ?? f.returnDate ?? 'ow';
      candidate = `${f.id}-${retTag}-${f.departureTime.replace(':', '')}`;
    }
    let seq = 1;
    while (used.has(candidate)) {
      changed = true;
      candidate = `${f.id}-${idx}-${seq++}`;
    }
    used.add(candidate);
    return candidate === f.id ? f : { ...f, id: candidate };
  });
  return { items, changed };
}

function syncCountryExclusions(state: BootstrapPayload): BootstrapPayload {
  const excludedSet = new Set(
    (state.settings.excludedCountryCodes ?? []).map((code) => code.trim().toUpperCase()).filter(Boolean)
  );
  for (const country of state.countries) {
    if (!country.isActive) {
      excludedSet.add(country.code.toUpperCase());
    }
  }
  state.settings.excludedCountryCodes = Array.from(excludedSet);
  state.countries = state.countries.map((country) => ({
    ...country,
    isActive: !excludedSet.has(country.code.toUpperCase()),
  }));
  return state;
}

function isLegacySampleSource(source?: string): boolean {
  const s = source ?? '';
  return (
    s.includes('테스트') ||
    s.includes('시드 DB') ||
    s === '초기 시드' ||
    s === '추적 기록'
  );
}

export function loadState(): BootstrapPayload {
  if (memoryState) {
    return refreshRuntimeIntegrationStatus(memoryState);
  }

  try {
    if (fs.existsSync(STATE_FILE)) {
      const raw = fs.readFileSync(STATE_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as BootstrapPayload;
      const fresh = createInitialBootstrapPayload();
      const todayKst = getTodayKstDateString();

      const rawFlights = Array.isArray(parsed.flights) ? parsed.flights : [];
      const activeFlights = rawFlights.filter(
        (f) =>
          !f.isTestData &&
          !isLegacySampleSource(f.dataSource) &&
          f.departureDate >= addDaysKst(todayKst, 10) &&
          (f.tripType === 'oneway' || Boolean(f.returnDepartureTime && f.returnArrivalTime))
      );
      let cleanedTestHistory = activeFlights.length !== rawFlights.length;
      const cleanedFlights = activeFlights.map((f) => {
        if (!Array.isArray(f.priceHistory)) return f;
        const livePoints = f.priceHistory.filter((pt) => !isLegacySampleSource(pt.source));
        if (livePoints.length === f.priceHistory.length) return f;
        cleanedTestHistory = true;
        return {
          ...f,
          priceHistory:
            livePoints.length > 0
              ? livePoints
              : [{ dateKst: todayKst, priceKrw: f.listedPrice, source: f.dataSource }],
        };
      });

      const rawNotifications = Array.isArray(parsed.notifications) ? parsed.notifications : [];
      const filteredNotifications = rawNotifications.filter(
        (n) => !n.isTestData && !(n.title ?? '').includes('테스트')
      );
      const testNotifsRemoved = filteredNotifications.length !== rawNotifications.length;
      const enrichedNotifications = filteredNotifications.map((n) => {
        if (
          n.departureTime &&
          n.arrivalTime &&
          (!n.returnDate || (n.returnDepartureDate && n.returnArrivalDate))
        ) {
          return n;
        }
        const routeMatch =
          cleanedFlights.find(
            (f) =>
              n.routeLabel.includes(`(${f.departureAirport})`) &&
              n.routeLabel.includes(`(${f.arrivalAirportCode})`) &&
              f.departureDate === n.departureDate &&
              (!n.returnDate || (f.returnArrivalDate ?? f.returnDate) === n.returnDate)
          ) ??
          cleanedFlights.find(
            (f) =>
              n.routeLabel.includes(`(${f.departureAirport})`) &&
              n.routeLabel.includes(`(${f.arrivalAirportCode})`) &&
              f.departureDate === n.departureDate
          ) ??
          cleanedFlights.find(
            (f) =>
              n.routeLabel.includes(`(${f.departureAirport})`) &&
              n.routeLabel.includes(`(${f.arrivalAirportCode})`)
          );
        if (!routeMatch) return n;
        return {
          ...n,
          departureTime: n.departureTime ?? routeMatch.departureTime,
          arrivalDate: n.arrivalDate ?? routeMatch.arrivalDate,
          arrivalTime: n.arrivalTime ?? routeMatch.arrivalTime,
          returnDepartureDate: n.returnDepartureDate ?? routeMatch.returnDepartureDate,
          returnDepartureTime: n.returnDepartureTime ?? routeMatch.returnDepartureTime,
          returnArrivalDate: n.returnArrivalDate ?? routeMatch.returnArrivalDate,
          returnArrivalTime: n.returnArrivalTime ?? routeMatch.returnArrivalTime,
        };
      });

      const mergedCountries = parsed.countries?.length
        ? [
            ...parsed.countries,
            ...fresh.countries.filter(
              (fc) => !parsed.countries.some((pc) => pc.code === fc.code)
            ),
          ]
        : fresh.countries;

      const mergedAirlines = parsed.airlines?.length
        ? [
            ...parsed.airlines,
            ...fresh.airlines.filter(
              (fa) => !parsed.airlines.some((pa) => pa.code === fa.code)
            ),
          ]
        : fresh.airlines;

      const rawWatchlist = Array.isArray(parsed.watchlist) ? parsed.watchlist : [];
      const cleanedWatchlist = rawWatchlist.filter((w) => !LEGACY_SEED_WATCHLIST_IDS.has(w.id));
      const seedWatchlistRemoved = cleanedWatchlist.length !== rawWatchlist.length;

      const rawLogs = Array.isArray(parsed.searchLogs) ? parsed.searchLogs : [];
      const cleanedSearchLogs = rawLogs.filter((l) => !isLegacySampleSource(l.source));
      const testLogsRemoved = cleanedSearchLogs.length !== rawLogs.length;

      const rawPromotions = Array.isArray(parsed.promotions) ? parsed.promotions : [];
      const cleanedPromotions = rawPromotions.filter(
        (p) => !LEGACY_SEED_PROMOTION_IDS.has(p.id)
      );
      const seedPromosRemoved = cleanedPromotions.length !== rawPromotions.length;

      const rawCards = Array.isArray(parsed.creditCards) ? parsed.creditCards : [];
      const cleanedCards = rawCards.filter((c) => !LEGACY_SEED_CARD_IDS.has(c.id));
      const seedCardsRemoved = cleanedCards.length !== rawCards.length;

      const rawCustomRadars = Array.isArray(parsed.customRadars) ? parsed.customRadars : [];
      let cleanedSeedRadars = false;
      const cleanedCustomRadars = rawCustomRadars
        .filter((r) => {
          if (LEGACY_SEED_RADAR_IDS.has(r.id)) {
            cleanedSeedRadars = true;
            return false;
          }
          return true;
        })
        .map((r) => {
          if (!Array.isArray(r.priceHistory)) return r;
          const liveHist = r.priceHistory.filter((pt) => !isLegacySampleSource(pt.source));
          if (liveHist.length === r.priceHistory.length) return r;
          cleanedSeedRadars = true;
          return {
            ...r,
            priceHistory: liveHist,
            ...(liveHist.length === 0 && !r.lastMatchedOfferId
              ? { lastMatchedPriceKrw: undefined, lastMatchedSummary: undefined }
              : {}),
          };
        });

      const parsedAlert = parsed.settings?.alertChannels;
      const rawChatId = parsedAlert?.telegramChatId?.trim() ?? '';
      const hasValidChatId = /^-?\d+$/.test(rawChatId);
      const mergedAlertChannels = {
        ...fresh.settings.alertChannels,
        ...(parsedAlert ?? {}),
        telegram: hasValidChatId
          ? (parsedAlert?.telegram ?? fresh.settings.alertChannels.telegram)
          : fresh.settings.alertChannels.telegram,
        telegramChatId: hasValidChatId
          ? rawChatId
          : fresh.settings.alertChannels.telegramChatId,
        autoAlertGrades:
          Array.isArray(parsedAlert?.autoAlertGrades)
            ? parsedAlert.autoAlertGrades
            : fresh.settings.alertChannels.autoAlertGrades,
      };

      const { items: uniqueFlights, changed: idsFixed } = ensureUniqueFlightIds(cleanedFlights);

      const existingAirports = parsed.settings?.selectedAirports;
      const airportVersion = parsed.settings?.airportDefaultsVersion ?? 1;
      const isLegacyAllThree =
        Array.isArray(existingAirports) &&
        existingAirports.length === 3 &&
        ['ICN', 'GMP', 'CJJ'].every((code) => existingAirports.includes(code as 'ICN' | 'GMP' | 'CJJ'));
      const pusDefaultMigrated = airportVersion < 2 && isLegacyAllThree;
      const nextSelectedAirports = pusDefaultMigrated
        ? (['ICN', 'GMP', 'CJJ', 'PUS'] as const)
        : existingAirports;

      memoryState = syncCountryExclusions({
        ...fresh,
        cities: fresh.cities,
        promotions: cleanedPromotions,
        promoNews: Array.isArray(parsed.promoNews) ? parsed.promoNews : [],
        lastPromoScanAtKst: parsed.lastPromoScanAtKst,
        lccMonitorFeeds: Array.isArray(parsed.lccMonitorFeeds) ? parsed.lccMonitorFeeds : [],
        lastLccScanAtKst: parsed.lastLccScanAtKst,
        countries: mergedCountries,
        airlines: mergedAirlines,
        creditCards: cleanedCards,
        watchlist: cleanedWatchlist,
        customRadars: cleanedCustomRadars,
        notifications: enrichedNotifications,
        searchLogs: cleanedSearchLogs,
        settings: parsed.settings
          ? {
              ...fresh.settings,
              ...parsed.settings,
              selectedAirports: Array.isArray(nextSelectedAirports) && nextSelectedAirports.length > 0
                ? [...nextSelectedAirports]
                : fresh.settings.selectedAirports,
              airportDefaultsVersion: 2,
              alertChannels: mergedAlertChannels,
              excludedCountryCodes: Array.isArray(parsed.settings.excludedCountryCodes)
                ? parsed.settings.excludedCountryCodes
                : fresh.settings.excludedCountryCodes,
            }
          : fresh.settings,
        flights: uniqueFlights,
        feasibilityReport: FEASIBILITY_REPORT,
      });
      if (
        idsFixed ||
        testNotifsRemoved ||
        cleanedTestHistory ||
        seedWatchlistRemoved ||
        testLogsRemoved ||
        seedPromosRemoved ||
        seedCardsRemoved ||
        cleanedSeedRadars ||
        pusDefaultMigrated
      ) {
        saveState(memoryState);
      }
      return refreshRuntimeIntegrationStatus(memoryState);
    }
  } catch (err) {
    console.warn('[store] Failed to load persisted state, initializing empty clean state:', err);
  }

  memoryState = createInitialBootstrapPayload();
  saveState(memoryState);
  return refreshRuntimeIntegrationStatus(memoryState);
}

function refreshRuntimeIntegrationStatus(state: BootstrapPayload): BootstrapPayload {
  const todayKst = getTodayKstDateString();
  state.integrationStatus = {
    travelpayoutsConfigured: isTravelpayoutsConfigured(),
    serpapiConfigured: isSerpApiConfigured(),
    telegramConfigured: isTelegramConfigured(state.settings.alertChannels.telegramChatId),
    telegramTokenConfigured: Boolean(process.env.TELEGRAM_BOT_TOKEN),
    emailWebhookConfigured: Boolean(process.env.EMAIL_WEBHOOK_URL),
    activeMode: isAnyLiveFlightApiConfigured() ? 'HYBRID_LIVE' : 'TEST_DATA',
    todayKst,
    minDepartureDateKst: addDaysKst(todayKst, Math.max(10, state.settings.minDaysUntilDeparture)),
  };
  return state;
}

export function saveState(state: BootstrapPayload): void {
  memoryState = state;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), 'utf-8');
  } catch (err) {
    console.error('[store] Failed to persist state:', err);
  }
}

export function resetStateToSeed(): BootstrapPayload {
  memoryState = createInitialBootstrapPayload();
  saveState(memoryState);
  return refreshRuntimeIntegrationStatus(memoryState);
}

