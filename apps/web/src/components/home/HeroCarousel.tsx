import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '../../i18n/context';

const SLIDES = [
  { id: 1, image: '/hero/v2_tf6b6c.png' },
  { id: 2, image: '/hero/v2_tf6b5m.png' },
  { id: 3, image: '/hero/v2_tf6b6t.png' },
  { id: 4, image: '/hero/v2_tf6b76.png' },
];

export function HeroCarousel() {
  const { locale } = useI18n();
  const [active, setActive] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setActive((i) => (i + 1) % SLIDES.length);
    }, 6000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <section className="home-hero">
      <div className="home-hero-slides">
        <div
          className="home-hero-track"
          style={{ transform: `translateX(-${active * 100}%)` }}
        >
          {SLIDES.map((slide) => (
            <div
              key={slide.id}
              className="home-hero-slide"
              style={{ backgroundImage: `url(${slide.image})` }}
            />
          ))}
        </div>
        <div className="home-hero-panel-overlay" />
      </div>

      <div className="home-hero-content">
        <h1 className="home-hero-title">AI E-COMMERCE VIDEO</h1>
        <p className="home-hero-subtitle">
          {locale === 'zh'
            ? 'With AI, e-commerce videos can be quickly generated with just one click'
            : 'With AI, e-commerce videos can be quickly generated with just one click'}
        </p>

        <div className="home-hero-buttons">
          <Link to="/ecommerce/video" className="home-hero-btn home-hero-btn--commerce">
            E-Commerce
          </Link>
          <Link to="/digital-human" className="home-hero-btn home-hero-btn--digital">
            Digital Human
          </Link>
          <Link to="/free-mode" className="home-hero-btn home-hero-btn--free">
            Free Mode
          </Link>
        </div>
      </div>

      <div className="home-hero-dots" role="tablist" aria-label="Carousel">
        {SLIDES.map((s, i) => (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={i === active}
            className={`home-hero-dot${i === active ? ' active' : ''}`}
            onClick={() => setActive(i)}
          />
        ))}
      </div>
    </section>
  );
}
