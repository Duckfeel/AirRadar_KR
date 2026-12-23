import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { useMemo, useState } from 'react';
import { FeasibilityCategory, FeasibilityItem, IntegrationStatus } from '../types/flight';

interface FeasibilityViewProps {
  items: FeasibilityItem[];
  integrationStatus: IntegrationStatus;
}

const CATEGORIES: Array<'ALL' | FeasibilityCategory> = [
  'ALL',
  '구현 완료',
  '제한적 구현 완료',
  '즉시 구현 가능',
  '외부 API 연동 필요',
  '제한적으로 구현 가능',
  '별도 비용 발생',
  '현재 구현 불가',
];

const CATEGORY_STYLE: Record<FeasibilityCategory, string> = {
  '구현 완료': 'bg-emerald-50 text-emerald-800 border-emerald-200',
  '제한적 구현 완료': 'bg-amber-50 text-amber-800 border-amber-300',
  '즉시 구현 가능': 'bg-teal-50 text-teal-800 border-teal-200',
  '외부 API 연동 필요': 'bg-blue-50 text-blue-800 border-blue-200',
  '제한적으로 구현 가능': 'bg-orange-50 text-orange-800 border-orange-200',
  '별도 비용 발생': 'bg-slate-100 text-slate-800 border-slate-300',
  '현재 구현 불가': 'bg-rose-50 text-rose-800 border-rose-200',
};

export function FeasibilityView({ items, integrationStatus }: FeasibilityViewProps) {
  const [filter, setFilter] = useState<'ALL' | FeasibilityCategory>('ALL');

  const counts = useMemo(() => {
    const map = new Map<FeasibilityCategory, number>();
    for (const c of CATEGORIES) {
      if (c !== 'ALL') map.set(c, 0);
    }
    for (const item of items) {
      map.set(item.category, (map.get(item.category) ?? 0) + 1);
    }
    return map;
  }, [items]);

  const visibleCategories = useMemo(
    () =>
      CATEGORIES.filter((cat) => {
        if (cat === 'ALL' || cat === '구현 완료' || cat === '제한적 구현 완료') return true;
        return (counts.get(cat) ?? 0) > 0;
      }),
    [counts]
  );

  const filtered = useMemo(
    () => (filter === 'ALL' ? items : items.filter((i) => i.category === filter)),
    [items, filter]
  );

  const completedCount = counts.get('구현 완료') ?? 0;
  const limitedCount = counts.get('제한적 구현 완료') ?? 0;

  return (
    <div className="space-y-6">
      {/* Header Summary */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              기술 타당성 분석 보고서 및 실제 구현 현황
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              초기 10대 타당성 평가 항목과 추가 요청 기능의 실제 구현 여부를 점검해{' '}
              <strong className="text-emerald-700">구현 완료({completedCount}건)</strong>와{' '}
              <strong className="text-amber-700">제한적 구현 완료({limitedCount}건)</strong>로 구분 정리합니다.
            </p>
          </div>
          <div className="text-xs font-mono text-slate-600 bg-slate-50 border border-slate-200 rounded-md px-3 py-2 space-y-0.5">
            <div>
              Travelpayouts (무료):{' '}
              {integrationStatus.travelpayoutsConfigured ? '연동됨 (LIVE)' : '미설정 (시드 모드)'}
            </div>
            <div>
              SerpApi Google Flights:{' '}
              {integrationStatus.serpapiConfigured ? '연동됨 (LIVE)' : '미설정'}
            </div>
            <div>
              Telegram Bot: {integrationStatus.telegramConfigured ? '연동됨' : '미설정'}
            </div>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
          {visibleCategories.map((cat) => {
            const count = cat === 'ALL' ? items.length : counts.get(cat) ?? 0;
            return (
              <button
                key={cat}
                onClick={() => setFilter(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                  filter === cat
                    ? 'bg-slate-900 text-white border-slate-900'
                    : cat === '구현 완료'
                      ? 'bg-emerald-50/70 text-emerald-800 border-emerald-200 hover:bg-emerald-100/70'
                      : cat === '제한적 구현 완료'
                        ? 'bg-amber-50/70 text-amber-800 border-amber-200 hover:bg-amber-100/70'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {cat === 'ALL' ? '전체 항목' : cat} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Feasibility & Implementation Cards */}
      <div className="space-y-4">
        {filtered.map((item) => (
          <article
            key={item.id}
            className="bg-white border border-slate-200 rounded-lg p-5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-semibold text-slate-900">{item.topic}</h3>
                {item.initialFeasibility && (
                  <span className="px-2 py-0.5 text-[11px] font-medium rounded bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap">
                    {item.initialFeasibility}
                  </span>
                )}
              </div>
              <span
                className={`px-2.5 py-0.5 text-xs font-semibold rounded border whitespace-nowrap ${CATEGORY_STYLE[item.category]}`}
              >
                {item.category}
              </span>
            </div>

            <p className="text-sm font-medium text-slate-800">{item.summary}</p>

            {item.implementedFeatures && item.implementedFeatures.length > 0 && (
              <div className="bg-emerald-50/50 border border-emerald-200 rounded-md px-3.5 py-2.5 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-900">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <span>실제 구현 완료 내역</span>
                </div>
                <ul className="list-disc pl-5 space-y-0.5 text-xs text-slate-700">
                  {item.implementedFeatures.map((feat, idx) => (
                    <li key={idx}>{feat}</li>
                  ))}
                </ul>
              </div>
            )}

            {item.limitationsOrNextAction && (
              <div className="bg-amber-50/70 border border-amber-200 rounded-md px-3.5 py-2.5 flex items-start gap-2 text-xs text-amber-950">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <span>{item.limitationsOrNextAction}</span>
              </div>
            )}

            <div className="text-xs text-slate-600 whitespace-pre-line leading-relaxed pt-2 border-t border-slate-100">
              {item.details}
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-md px-3.5 py-2.5 text-xs text-slate-700 flex items-start gap-2">
              <Info className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold text-slate-900">구현 아키텍처 및 대안: </span>
                <span>{item.alternativeOrArchitecture}</span>
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
