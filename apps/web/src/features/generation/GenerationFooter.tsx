import type { ReactNode } from 'react';
import { QuoteBreakdown } from '@/features/billing/QuoteBreakdown';
import { GenerateActionBar } from '@/components/ecommerce/EcommerceFormFields';
import type { Quote } from '@/types/domain';
import type { ModelCapability } from '@/types/domain';

interface GenerationFooterProps {
  quote: Quote | null;
  quoting?: boolean;
  locale?: 'zh' | 'en';
  models: ModelCapability[];
  modelCode: string;
  onModelChange: (code: string) => void;
  modelsLoading?: boolean;
  points?: number;
  onGenerate: () => void;
  generating?: boolean;
  disabled?: boolean;
  onClear?: () => void;
  error?: string | null;
  extra?: ReactNode;
}

export function GenerationFooter({
  quote,
  quoting = false,
  locale = 'en',
  models,
  modelCode,
  onModelChange,
  modelsLoading = false,
  points = 20,
  onGenerate,
  generating = false,
  disabled = false,
  onClear,
  error,
  extra,
}: GenerationFooterProps) {
  return (
    <div className="ws-ev-footer-stack">
      {extra}
      <QuoteBreakdown quote={quote} loading={quoting && !quote} locale={locale} />
      <GenerateActionBar
        models={models}
        modelCode={modelCode}
        onModelChange={onModelChange}
        modelsLoading={modelsLoading}
        points={quote?.credits ?? points}
        onGenerate={onGenerate}
        generating={generating}
        disabled={disabled}
        onClear={onClear}
        error={error}
      />
    </div>
  );
}
