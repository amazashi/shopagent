import type { ReactNode } from 'react';
import { ActionFooter, GenerateActionBar } from '../ecommerce/EcommerceFormFields';
import { FreeModeCategoryTabs } from './FreeModeCategoryTabs';
import { FreeModeImageTabs } from './FreeModeImageTabs';
import { FreeModeVideoTabs } from './FreeModeVideoTabs';
import { FeatureParameterProvider } from '@/features/generation/FeatureParameterProvider';

interface FreeModeShellProps {
  featureCode: string;
  mode: 'video' | 'image';
  preview: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  withModel?: boolean;
}

export function FreeModeShell({
  featureCode,
  mode,
  preview,
  children,
  actions,
  withModel = true,
}: FreeModeShellProps) {
  return (
    <FeatureParameterProvider featureCode={featureCode}>
    <div className="ws-ev-page">
      <div className="ws-ev-center">
        <div className="ws-ev-workspace">
          <div className="ws-ev-preview-col">{preview}</div>
          <div className="ws-ev-form-col">
            <div className="ws-ev-form-scroll">
              <FreeModeCategoryTabs />
              {mode === 'video' ? <FreeModeVideoTabs /> : <FreeModeImageTabs />}
              <div className="ws-ev-form-fields">{children}</div>
            </div>
          </div>
        </div>
        <div className="ws-ev-footer">
          {actions ?? (withModel ? <GenerateActionBar /> : <ActionFooter />)}
        </div>
      </div>
    </div>
    </FeatureParameterProvider>
  );
}
