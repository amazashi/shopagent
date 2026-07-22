import type { ReactNode } from 'react';
import { ActionFooter } from '../ecommerce/EcommerceFormFields';
import { DigitalHumanTabs } from './DigitalHumanTabs';
import { FeatureParameterProvider } from '@/features/generation/FeatureParameterProvider';

interface DigitalHumanShellProps {
  featureCode: string;
  preview: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  actions?: ReactNode;
}

export function DigitalHumanShell({
  featureCode,
  preview,
  children,
  footer,
  actions,
}: DigitalHumanShellProps) {
  return (
    <FeatureParameterProvider featureCode={featureCode}>
    <div className="ws-ev-page">
      <div className="ws-ev-center">
        <div className="ws-ev-workspace">
          <div className="ws-ev-preview-col">{preview}</div>
          <div className="ws-ev-form-col">
            <div className="ws-ev-form-scroll">
              <DigitalHumanTabs />
              <div className="ws-ev-form-fields">{children}</div>
              {footer}
            </div>
          </div>
        </div>
        <div className="ws-ev-footer">{actions ?? <ActionFooter points={120} />}</div>
      </div>
    </div>
    </FeatureParameterProvider>
  );
}
