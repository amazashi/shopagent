import type { Quote } from '@/types/domain';

interface QuoteBreakdownProps {
  quote: Quote | null;
  loading?: boolean;
  locale?: 'zh' | 'en';
}

export function QuoteBreakdown({ quote, loading = false, locale = 'en' }: QuoteBreakdownProps) {
  if (loading) {
    return (
      <div className="ws-quote-breakdown ws-quote-breakdown--loading">
        {locale === 'zh' ? '正在计算报价...' : 'Calculating quote...'}
      </div>
    );
  }

  if (!quote) return null;

  const { breakdown, credits } = quote;

  return (
    <div className="ws-quote-breakdown">
      <div className="ws-quote-breakdown-title">
        {locale === 'zh' ? '报价明细' : 'Quote breakdown'}
      </div>
      <div className="ws-quote-breakdown-rows">
        <div className="ws-quote-breakdown-row">
          <span>{locale === 'zh' ? '模型' : 'Model'}</span>
          <span>{breakdown.model}</span>
        </div>
        {breakdown.resolution && (
          <div className="ws-quote-breakdown-row">
            <span>{locale === 'zh' ? '分辨率' : 'Resolution'}</span>
            <span>{breakdown.resolution}</span>
          </div>
        )}
        {breakdown.duration !== undefined && (
          <div className="ws-quote-breakdown-row">
            <span>{locale === 'zh' ? '时长' : 'Duration'}</span>
            <span>{breakdown.duration}s</span>
          </div>
        )}
        {breakdown.unitPoints !== undefined && (
          <div className="ws-quote-breakdown-row">
            <span>{locale === 'zh' ? '单次积分' : 'Points per output'}</span>
            <span>{breakdown.unitPoints}</span>
          </div>
        )}
        <div className="ws-quote-breakdown-row">
          <span>{locale === 'zh' ? '数量倍率' : 'Multiplier'}</span>
          <span>×{breakdown.featureMultiplier}</span>
        </div>
        <div className="ws-quote-breakdown-row ws-quote-breakdown-row--total">
          <span>{locale === 'zh' ? '合计' : 'Total'}</span>
          <span>{credits} {locale === 'zh' ? '积分' : 'pts'}</span>
        </div>
      </div>
    </div>
  );
}
