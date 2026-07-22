import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useEcommerceHub } from '@/hooks/useEcommerceHub';

type HubTab = 'video' | 'image';

export function EcommerceHubView() {
  const [activeTab, setActiveTab] = useState<HubTab>('video');
  const { items: features, loading } = useEcommerceHub(activeTab);

  return (
    <div className="ws-ecommerce-hub">
      <nav className="ws-ecommerce-tabs" aria-label="E-Commerce categories">
        <button
          type="button"
          className={`ws-ecommerce-tab${activeTab === 'video' ? ' active' : ''}`}
          onClick={() => setActiveTab('video')}
        >
          Create Video
        </button>
        <button
          type="button"
          className={`ws-ecommerce-tab${activeTab === 'image' ? ' active' : ''}`}
          onClick={() => setActiveTab('image')}
        >
          Create Image
        </button>
      </nav>

      <div className={`ws-ecommerce-grid${activeTab === 'image' ? ' ws-ecommerce-grid--two' : ''}`}>
        {loading && features.length === 0 ? (
          <p className="ws-ecommerce-hub-empty">Loading features…</p>
        ) : (
          features.map((feature) => (
            <Link key={feature.id} to={feature.path} className="ws-ecommerce-card">
              <p className="ws-ecommerce-card-desc">{feature.description}</p>
              <div className="ws-ecommerce-card-visual">
                <div className="ws-ecommerce-card-frame">
                  <img src={feature.image} alt="" />
                  <span className="ws-ecommerce-card-title">{feature.title}</span>
                </div>
              </div>
            </Link>
          ))
        )}
      </div>
    </div>
  );
}
