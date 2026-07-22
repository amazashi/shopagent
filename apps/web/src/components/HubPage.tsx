import { Link } from 'react-router-dom';
import type { LucideIcon } from 'lucide-react';
import { ArrowRight } from 'lucide-react';
import { useI18n } from '../i18n/context';

export interface HubLink {
  path: string;
  titleZh: string;
  titleEn: string;
  descZh: string;
  descEn: string;
  icon: LucideIcon;
}

export function HubPage({
  titleZh,
  titleEn,
  descZh,
  descEn,
  links,
}: {
  titleZh: string;
  titleEn: string;
  descZh: string;
  descEn: string;
  links: HubLink[];
}) {
  const { locale } = useI18n();

  return (
    <div>
      <div className="page-header">
        <h1>{locale === 'zh' ? titleZh : titleEn}</h1>
        <p>{locale === 'zh' ? descZh : descEn}</p>
      </div>
      <div className="hub-grid">
        {links.map((link) => {
          const Icon = link.icon;
          return (
            <Link key={link.path} to={link.path} className="hub-card">
              <div className="feature-icon">
                <Icon size={22} />
              </div>
              <h3>{locale === 'zh' ? link.titleZh : link.titleEn}</h3>
              <p>{locale === 'zh' ? link.descZh : link.descEn}</p>
              <span className="btn btn-ghost">
                {locale === 'zh' ? '进入' : 'Open'} <ArrowRight size={16} />
              </span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
