import { ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  Airport,
  City,
  Country,
  DealGrade,
  DepartureAirportCode,
  EnrichedFlightOffer,
} from '../types/flight';
import { formatKrw, getFlightScheduleDisplay } from '../utils/flightCalc';
import { DealGradeTag } from './GradeBadge';

interface MapViewProps {
  offers: EnrichedFlightOffer[];
  airports: Airport[];
  cities: City[];
  countries: Country[];
  minDaysUntilDeparture?: number;
  onSelectFlight: (flight: EnrichedFlightOffer) => void;
}

const SVG_W = 860;
const SVG_H = 560;

// Equirectangular/Mercator-adjusted projection for East & Southeast Asia (lng 95..147, lat -1..46)
function projectCoords(lat: number, lng: number): { x: number; y: number } {
  const minLng = 95;
  const maxLng = 147;
  const minLat = -1;
  const maxLat = 46;
  const x = ((lng - minLng) / (maxLng - minLng)) * SVG_W;
  const y = SVG_H - ((lat - minLat) / (maxLat - minLat)) * SVG_H;
  return { x, y };
}

// Simplified geographic landmass polygons (Korea, Japan, China coast, Taiwan, Indochina, Philippines, Malaysia/Indonesia)
const LANDMASS_POLYGONS: Array<{ name: string; coords: Array<[number, number]> }> = [
  {
    name: 'Korea',
    coords: [
      [38.3, 126.1],
      [38.6, 128.4],
      [37.0, 129.4],
      [35.1, 129.1],
      [34.6, 126.3],
      [36.5, 126.2],
    ],
  },
  {
    name: 'JapanMain',
    coords: [
      [31.4, 130.3],
      [33.8, 130.6],
      [34.4, 132.4],
      [35.6, 135.4],
      [36.8, 137.2],
      [40.8, 140.2],
      [41.4, 141.3],
      [38.2, 141.0],
      [35.4, 140.4],
      [34.6, 136.8],
      [33.5, 133.5],
      [31.9, 131.4],
    ],
  },
  {
    name: 'Hokkaido',
    coords: [
      [41.5, 140.1],
      [43.8, 141.6],
      [45.3, 142.1],
      [43.4, 145.6],
      [42.0, 143.2],
      [42.3, 140.9],
    ],
  },
  {
    name: 'Okinawa',
    coords: [
      [26.87, 128.25],
      [26.65, 128.32],
      [26.15, 127.85],
      [26.08, 127.65],
      [26.45, 127.72],
      [26.72, 127.95],
    ],
  },
  {
    name: 'Taiwan',
    coords: [
      [25.2, 121.5],
      [24.2, 121.7],
      [22.0, 120.8],
      [22.6, 120.2],
      [24.3, 120.5],
    ],
  },
  {
    name: 'EastAsiaMainland',
    coords: [
      [45.5, 95.0],
      [45.5, 134.0],
      [42.0, 130.5],
      [39.8, 124.2],
      [38.9, 121.5],
      [40.0, 119.5],
      [37.5, 122.4],
      [35.9, 120.3],
      [31.4, 121.9],
      [29.8, 122.2],
      [24.5, 118.2],
      [22.2, 114.2],
      [21.4, 108.1],
      [16.0, 108.3],
      [11.9, 109.2],
      [10.2, 106.8],
      [10.5, 103.5],
      [13.4, 100.5],
      [9.2, 99.8],
      [5.5, 103.2],
      [1.3, 103.8],
      [3.1, 101.2],
      [8.0, 98.2],
      [16.0, 96.5],
      [22.0, 95.0],
    ],
  },
  {
    name: 'PhilippinesNorth',
    coords: [
      [18.5, 120.6],
      [18.2, 122.3],
      [14.2, 122.9],
      [12.8, 124.1],
      [14.4, 120.6],
      [16.2, 119.8],
    ],
  },
  {
    name: 'PhilippinesVisayas',
    coords: [
      [11.6, 122.0],
      [11.4, 125.5],
      [7.2, 126.3],
      [6.1, 124.8],
      [9.6, 123.3],
    ],
  },
];

export function MapView({
  offers,
  airports,
  cities,
  countries,
  minDaysUntilDeparture = 10,
  onSelectFlight,
}: MapViewProps) {
  const [airportFilter, setAirportFilter] = useState<'ALL' | DepartureAirportCode>('ALL');
  const [countryFilter, setCountryFilter] = useState<string>('ALL');
  const [gradeFilter, setGradeFilter] = useState<'ALL' | DealGrade>('ALL');
  const [maxPrice, setMaxPrice] = useState<number>(600000);
  const [zoom, setZoom] = useState<number>(1);
  const [selectedCityCode, setSelectedCityCode] = useState<string>('TAK');
  const minDays = Math.max(10, minDaysUntilDeparture);

  const roundtripOffers = useMemo(
    () =>
      offers.filter(
        (o) =>
          o.isDirect &&
          o.tripType === 'roundtrip' &&
          o.daysUntilDeparture >= minDays &&
          (airportFilter === 'ALL' || o.departureAirport === airportFilter) &&
          (countryFilter === 'ALL' || o.countryCode === countryFilter) &&
          (gradeFilter === 'ALL' || o.dealGrade === gradeFilter) &&
          o.listedPrice <= maxPrice
      ),
    [offers, airportFilter, countryFilter, gradeFilter, maxPrice, minDays]
  );

  // Cities with actual matching offers (only render cities with real data, Section 5)
  const cityNodes = useMemo(() => {
    const cityMap = new Map(cities.map((c) => [c.code, c]));
    const grouped = new Map<string, EnrichedFlightOffer[]>();
    for (const o of roundtripOffers) {
      const arr = grouped.get(o.arrivalCityCode) ?? [];
      arr.push(o);
      grouped.set(o.arrivalCityCode, arr);
    }

    const nodes: Array<{
      city: City;
      bestOffer: EnrichedFlightOffer;
      allOffers: EnrichedFlightOffer[];
      pos: { x: number; y: number };
    }> = [];

    for (const [code, list] of grouped.entries()) {
      const city = cityMap.get(code);
      if (!city) continue;
      const sorted = [...list].sort((a, b) => a.listedPrice - b.listedPrice);
      nodes.push({
        city,
        bestOffer: sorted[0],
        allOffers: sorted,
        pos: projectCoords(city.lat, city.lng),
      });
    }
    return nodes.sort((a, b) => a.bestOffer.listedPrice - b.bestOffer.listedPrice);
  }, [roundtripOffers, cities]);

  const activeNode =
    cityNodes.find((n) => n.city.code === selectedCityCode) ?? cityNodes[0] ?? null;

  // Same-country city comparison (Section 5: 동일 국가 여러 도시 가격 비교)
  const sameCountryPeers = useMemo(() => {
    if (!activeNode) return [];
    return cityNodes.filter((n) => n.city.countryCode === activeNode.city.countryCode);
  }, [cityNodes, activeNode]);

  const originAirports = airports.filter((a) => a.isDepartureOrigin);

  return (
    <div className="space-y-5">
      {/* Map Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 bg-slate-100 rounded-lg">
            {(['ALL', 'ICN', 'GMP', 'CJJ', 'PUS'] as const).map((ap) => (
              <button
                key={ap}
                onClick={() => setAirportFilter(ap)}
                className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                  airportFilter === ap ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                {ap === 'ALL' ? '출발 전체' : ap}
              </button>
            ))}
          </div>

          <select
            value={countryFilter}
            onChange={(e) => setCountryFilter(e.target.value)}
            aria-label="국가 필터"
            className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
          >
            <option value="ALL">국가 전체</option>
            {countries
              .filter((c) => c.isActive)
              .map((c) => (
                <option key={c.code} value={c.code}>
                  {c.nameKo}
                </option>
              ))}
          </select>

          <select
            value={gradeFilter}
            onChange={(e) => setGradeFilter(e.target.value as 'ALL' | DealGrade)}
            aria-label="특가 등급 필터"
            className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
          >
            <option value="ALL">등급 전체</option>
            <option value="S급">S급만</option>
            <option value="A급">A급만</option>
            <option value="B급">B급만</option>
          </select>

          <select
            value={maxPrice}
            onChange={(e) => setMaxPrice(Number(e.target.value))}
            aria-label="최대 가격 필터"
            className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg font-mono tabular-nums"
          >
            <option value={200000}>20만원 이하</option>
            <option value={300000}>30만원 이하</option>
            <option value={450000}>45만원 이하</option>
            <option value={600000}>60만원 이하</option>
            <option value={1500000}>전체 가격</option>
          </select>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setZoom((z) => Math.min(2.4, +(z + 0.25).toFixed(2)))}
            className="p-1.5 rounded-md border border-slate-200 hover:bg-slate-50"
            aria-label="지도 확대"
          >
            <ZoomIn className="w-4 h-4 text-slate-700" />
          </button>
          <button
            onClick={() => setZoom((z) => Math.max(1, +(z - 0.25).toFixed(2)))}
            className="p-1.5 rounded-md border border-slate-200 hover:bg-slate-50"
            aria-label="지도 축소"
          >
            <ZoomOut className="w-4 h-4 text-slate-700" />
          </button>
          <button
            onClick={() => setZoom(1)}
            className="p-1.5 rounded-md border border-slate-200 hover:bg-slate-50"
            aria-label="지도 초기화"
          >
            <RotateCcw className="w-4 h-4 text-slate-700" />
          </button>
        </div>
      </div>

      {/* Main Split: Interactive SVG Route Map + Destination Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 items-start">
        <div className="xl:col-span-2 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>동아시아·동남아시아 직항 특가 노선도 ({cityNodes.length}개 도시 데이터 확인됨)</span>
            <span>도시 마커 클릭 시 공항별·도시별 상세 비교</span>
          </div>

          <div className="relative bg-slate-100 overflow-auto">
            <svg
              viewBox={`0 0 ${SVG_W} ${SVG_H}`}
              className="w-full h-auto block select-none"
              style={{
                transform: `scale(${zoom})`,
                transformOrigin: '60% 35%',
                transition: 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1)',
              }}
            >
              {/* Ocean background */}
              <rect x={0} y={0} width={SVG_W} height={SVG_H} fill="#EEF2F6" />

              {/* Graticule grid */}
              {[10, 20, 30, 40].map((lat) => {
                const { y } = projectCoords(lat, 100);
                return (
                  <line
                    key={`lat-${lat}`}
                    x1={0}
                    y1={y}
                    x2={SVG_W}
                    y2={y}
                    stroke="#DCE3EC"
                    strokeDasharray="3 4"
                    strokeWidth={1}
                  />
                );
              })}
              {[100, 110, 120, 130, 140].map((lng) => {
                const { x } = projectCoords(10, lng);
                return (
                  <line
                    key={`lng-${lng}`}
                    x1={x}
                    y1={0}
                    x2={x}
                    y2={SVG_H}
                    stroke="#DCE3EC"
                    strokeDasharray="3 4"
                    strokeWidth={1}
                  />
                );
              })}

              {/* Landmasses */}
              {LANDMASS_POLYGONS.map((poly) => {
                const pts = poly.coords
                  .map(([lat, lng]) => {
                    const { x, y } = projectCoords(lat, lng);
                    return `${x.toFixed(1)},${y.toFixed(1)}`;
                  })
                  .join(' ');
                return (
                  <polygon
                    key={poly.name}
                    points={pts}
                    fill={poly.name === 'Korea' ? '#CBD5E1' : '#FFFFFF'}
                    stroke="#CBD5E1"
                    strokeWidth={1.2}
                  />
                );
              })}

              {/* Great-circle arcs from origin airport to each city */}
              {cityNodes.map((node) => {
                const origin =
                  originAirports.find((o) => o.code === node.bestOffer.departureAirport) ??
                  originAirports[0];
                const p1 = projectCoords(origin.lat, origin.lng);
                const p2 = node.pos;
                const mx = (p1.x + p2.x) / 2;
                const my = (p1.y + p2.y) / 2 - Math.abs(p2.x - p1.x) * 0.14;
                const isSelected = activeNode?.city.code === node.city.code;
                return (
                  <path
                    key={`arc-${node.city.code}`}
                    d={`M ${p1.x} ${p1.y} Q ${mx} ${my} ${p2.x} ${p2.y}`}
                    fill="none"
                    stroke={isSelected ? '#1D4ED8' : '#94A3B8'}
                    strokeWidth={isSelected ? 2 : 1}
                    strokeOpacity={isSelected ? 0.9 : 0.45}
                    strokeDasharray={isSelected ? undefined : '3 3'}
                  />
                );
              })}

              {/* Korean Origin Markers (ICN, GMP, CJJ, PUS) */}
              {originAirports.map((ap) => {
                const p = projectCoords(ap.lat, ap.lng);
                const dy =
                  ap.code === 'GMP' ? -10 : ap.code === 'CJJ' ? 8 : ap.code === 'PUS' ? 14 : 0;
                const dx = ap.code === 'ICN' ? -14 : ap.code === 'PUS' ? -8 : 12;
                return (
                  <g key={ap.code}>
                    <circle cx={p.x} cy={p.y} r={4.5} fill="#0F172A" stroke="#FFFFFF" strokeWidth={1.5} />
                    <text
                      x={p.x + dx}
                      y={p.y + dy}
                      textAnchor={ap.code === 'ICN' || ap.code === 'PUS' ? 'end' : 'start'}
                      fontSize={9.5}
                      fontWeight={700}
                      fill="#0F172A"
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      {ap.code}
                    </text>
                  </g>
                );
              })}

              {/* Destination City Price Markers */}
              {cityNodes.map((node) => {
                const isSelected = activeNode?.city.code === node.city.code;
                const isS = node.bestOffer.dealGrade === 'S급';
                const isA = node.bestOffer.dealGrade === 'A급';
                const fillBg = isSelected
                  ? '#1D4ED8'
                  : isS
                  ? '#15803D'
                  : isA
                  ? '#0369A1'
                  : '#334155';

                const priceLabel = `${Math.round(node.bestOffer.listedPrice / 10000)}만`;

                return (
                  <g
                    key={node.city.code}
                    onClick={() => setSelectedCityCode(node.city.code)}
                    className="cursor-pointer"
                  >
                    <circle
                      cx={node.pos.x}
                      cy={node.pos.y}
                      r={isSelected ? 6 : 4.5}
                      fill={fillBg}
                      stroke="#FFFFFF"
                      strokeWidth={1.5}
                    />
                    <rect
                      x={node.pos.x + 7}
                      y={node.pos.y - 10}
                      width={74}
                      height={19}
                      rx={4}
                      fill={fillBg}
                      opacity={0.95}
                    />
                    <text
                      x={node.pos.x + 12}
                      y={node.pos.y + 3}
                      fontSize={9.5}
                      fontWeight={600}
                      fill="#FFFFFF"
                      fontFamily="DM Sans, Pretendard, sans-serif"
                    >
                      {node.city.nameKo} {priceLabel}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Selected City Inspector */}
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          {activeNode ? (
            <>
              <div className="p-5 border-b border-slate-200">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-xs text-slate-500">
                      {activeNode.bestOffer.countryNameKo} · 직항 도시
                    </span>
                    <h3 className="text-lg font-semibold text-slate-900">
                      {activeNode.city.nameKo} ({activeNode.city.airportCode})
                    </h3>
                  </div>
                  <DealGradeTag
                    grade={activeNode.bestOffer.dealGrade}
                    discountRate={activeNode.bestOffer.discountRate}
                  />
                </div>
                <p className="mt-2 text-xs text-slate-500">
                  최저가 {formatKrw(activeNode.bestOffer.listedPrice)} ({activeNode.bestOffer.departureAirport} 출발 ·{' '}
                  {activeNode.bestOffer.airlineNameKo})
                </p>
              </div>

              {/* Same-Country City Price Comparison */}
              {sameCountryPeers.length > 1 && (
                <div className="p-4 bg-slate-50 border-b border-slate-200 space-y-2">
                  <p className="text-xs font-semibold text-slate-700">
                    {activeNode.bestOffer.countryNameKo} 내 다른 직항 도시 최저가 비교
                  </p>
                  <div className="space-y-1">
                    {sameCountryPeers.map((peer) => (
                      <button
                        key={peer.city.code}
                        onClick={() => setSelectedCityCode(peer.city.code)}
                        className={`w-full px-2.5 py-1.5 rounded text-xs flex items-center justify-between transition-colors ${
                          peer.city.code === activeNode.city.code
                            ? 'bg-blue-50 text-blue-800 font-semibold'
                            : 'hover:bg-white text-slate-700'
                        }`}
                      >
                        <span>
                          {peer.city.nameKo} ({peer.bestOffer.departureAirport} 출발)
                        </span>
                        <span className="font-mono tabular-nums">
                          {formatKrw(peer.bestOffer.listedPrice)}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Offers for selected city */}
              <div className="divide-y divide-slate-100 max-h-[360px] overflow-y-auto">
                {activeNode.allOffers.map((offer) => (
                  <button
                    key={offer.id}
                    onClick={() => onSelectFlight(offer)}
                    className="w-full p-4 text-left hover:bg-slate-50 transition-colors flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900">
                        {offer.departureAirport} → {offer.arrivalAirportCode} · {offer.airlineNameKo}
                      </p>
                      {(() => {
                        const s = getFlightScheduleDisplay(offer);
                        return (
                          <div className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums space-y-0.5">
                            <p>가는 {s.outboundSummary}</p>
                            <p>
                              {s.isRoundtrip && s.returnSummary ? `귀국 ${s.returnSummary} · ` : ''}
                              {offer.checkedBaggageSpec}
                            </p>
                          </div>
                        );
                      })()}
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                        {formatKrw(offer.listedPrice)}
                      </p>
                      <p className="font-mono text-[11px] text-blue-700 tabular-nums">
                        실결제 {formatKrw(offer.realPay.estimatedFinalPrice)}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className="p-8 text-center text-xs text-slate-500">
              선택한 필터 조건에 맞는 직항 도시 데이터가 없습니다.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
