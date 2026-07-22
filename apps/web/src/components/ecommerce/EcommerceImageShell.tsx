import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { GenerateActionBar } from './EcommerceFormFields';
import { FeatureParameterProvider } from '@/features/generation/FeatureParameterProvider';

interface EcommerceImageShellProps {
  featureCode: string;
  preview: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
}

const IMAGE_TABS = [
  { path: '/ecommerce/image/listing-images', label: 'Listing' },
  { path: '/ecommerce/image/try-on', label: 'Try' },
] as const;

export function EcommerceImageShell({ featureCode, preview, children, actions }: EcommerceImageShellProps) {
  return (
    <FeatureParameterProvider featureCode={featureCode}>
    <div className="ws-ev-page">
      <div className="ws-ev-center">
        <div className="ws-ev-workspace">
          <div className="ws-ev-preview-col">{preview}</div>
          <div className="ws-ev-form-col">
            <div className="ws-ev-form-scroll">
              <nav className="ws-ev-tabs ws-ecommerce-image-tabs">
                {IMAGE_TABS.map((tab) => (
                  <NavLink
                    key={tab.path}
                    to={tab.path}
                    className={({ isActive }) => `ws-ev-tab${isActive ? ' active' : ''}`}
                  >
                    {tab.label}
                  </NavLink>
                ))}
              </nav>
              <div className="ws-ev-form-fields">{children}</div>
            </div>
          </div>
        </div>
        <div className="ws-ev-footer">{actions ?? <GenerateActionBar />}</div>
      </div>
    </div>
    </FeatureParameterProvider>
  );
}
