import { Link } from 'react-router-dom';
import { useI18n } from '../../i18n/context';

const VIDEO_IMAGE =
  'https://images.unsplash.com/photo-1436491865339-9a61a05fc44?w=520&h=360&fit=crop';
const IMAGE_IMAGE =
  'https://images.unsplash.com/photo-1476480862126-209bfaa8edc8?w=520&h=360&fit=crop';

const FREE_MODE_OPTIONS = [
  {
    path: '/free-mode/text-to-video',
    title: 'Video Generator',
    desc:
      'Transform text or images into stunning videos with the power of AI.',
    image: VIDEO_IMAGE,
  },
  {
    path: '/free-mode/text-to-image',
    title: 'Image Generator',
    desc: 'Generate high-quality images from simple text prompts.',
    image: IMAGE_IMAGE,
  },
] as const;

export function FreeModeHubView() {
  const { locale } = useI18n();

  return (
    <div className="ws-fm-hub">
      <h1 className="ws-fm-hub-title">
        {locale === 'zh' ? 'Free Mode' : 'Free Mode'}
      </h1>

      <div className="ws-fm-hub-grid">
        {FREE_MODE_OPTIONS.map((option) => (
          <Link key={option.path} to={option.path} className="ws-fm-hub-card">
            <p className="ws-fm-hub-desc">{option.desc}</p>
            <div className="ws-fm-hub-visual">
              <img src={option.image} alt="" />
              <span className="ws-fm-hub-visual-title">{option.title}</span>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
