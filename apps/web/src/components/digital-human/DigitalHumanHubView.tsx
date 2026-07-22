import { Zap } from 'lucide-react';
import { useI18n } from '../../i18n/context';

const AVATAR_IMAGE =
  'https://images.unsplash.com/photo-1492144534655-ae79c964c9d7?w=480&h=320&fit=crop';

export function DigitalHumanHubView() {
  const { locale } = useI18n();

  return (
    <div className="ws-dh-hub">
      <h1 className="ws-dh-hub-title">
        {locale === 'zh' ? 'Digital Avatar' : 'Digital Avatar'}
      </h1>

      <article className="ws-dh-hub-card">
        <p className="ws-dh-hub-desc">
          {locale === 'zh'
            ? 'Transform existing videos into lifelike AI avatars with natural expressions and perfect lip-sync.'
            : 'Transform existing videos into lifelike AI avatars with natural expressions and perfect lip-sync.'}
        </p>
        <div className="ws-dh-hub-visual">
          <img src={AVATAR_IMAGE} alt="" />
          <span className="ws-dh-hub-visual-title">Avatar</span>
          <Zap size={14} className="ws-dh-hub-visual-icon" fill="currentColor" />
        </div>
      </article>
    </div>
  );
}
