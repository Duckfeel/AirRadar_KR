import { DealGrade, PriceReliability } from '../types/flight';

export function DealGradeTag({
  grade,
  discountRate,
  title,
  fallbackLabel,
}: {
  grade: DealGrade;
  discountRate?: number;
  title?: string;
  fallbackLabel?: string;
}) {
  const styles: Record<DealGrade, string> = {
    'S급': 'bg-emerald-50 text-emerald-800 border-emerald-200',
    'A급': 'bg-blue-50 text-blue-800 border-blue-200',
    'B급': 'bg-sky-50 text-sky-800 border-sky-200',
    'C급': 'bg-slate-100 text-slate-700 border-slate-200',
    '일반': 'bg-white text-slate-600 border-slate-200',
    '데이터 부족': 'bg-amber-50 text-amber-800 border-amber-200',
  };

  const displayLabel = grade === '데이터 부족' && fallbackLabel ? fallbackLabel : grade;

  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium rounded border whitespace-nowrap shrink-0 tabular-nums ${styles[grade]}`}
    >
      <span>{displayLabel}</span>
      {typeof discountRate === 'number' && grade !== '데이터 부족' && discountRate > 0 && (
        <span className="font-mono text-[11px]">-{discountRate.toFixed(1)}%</span>
      )}
    </span>
  );
}

export function ReliabilityLabel({ reliability }: { reliability: PriceReliability }) {
  const styles: Record<PriceReliability, string> = {
    '높음': 'text-emerald-700',
    '보통': 'text-slate-600',
    '낮음': 'text-amber-700',
  };

  return (
    <span className={`text-xs font-medium whitespace-nowrap ${styles[reliability]}`}>
      신뢰도: {reliability}
    </span>
  );
}
