import type { ReactNode } from 'react';
import { FeatureParameterContext } from '@/hooks/useFeatureParameters';

export function FeatureParameterProvider({
  featureCode,
  children,
}: {
  featureCode: string;
  children: ReactNode;
}) {
  return (
    <FeatureParameterContext.Provider value={featureCode}>
      {children}
    </FeatureParameterContext.Provider>
  );
}
