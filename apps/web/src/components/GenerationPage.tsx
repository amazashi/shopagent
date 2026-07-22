import { Upload } from 'lucide-react';
import { useI18n } from '../i18n/context';

export interface GenerationField {
  name: string;
  labelZh: string;
  labelEn: string;
  type: 'text' | 'textarea' | 'select' | 'upload' | 'upload-multi';
  placeholder?: string;
  options?: string[];
  uploadHint?: string;
}

export interface GenerationPageProps {
  titleZh: string;
  titleEn: string;
  descZh: string;
  descEn: string;
  estimatedPoints?: number;
  fields: GenerationField[];
  models?: string[];
  onGenerate?: () => void;
}

export function GenerationPage({
  titleZh,
  titleEn,
  descZh,
  descEn,
  estimatedPoints = 20,
  fields,
  models = ['Wan 2.7', 'Seedance 2.0', 'Veo 3.1', 'GPT Image 2'],
  onGenerate,
}: GenerationPageProps) {
  const { locale, t } = useI18n();

  return (
    <div>
      <div className="page-header">
        <h1>{locale === 'zh' ? titleZh : titleEn}</h1>
        <p>{locale === 'zh' ? descZh : descEn}</p>
      </div>

      <div className="card">
        <div className="form-grid">
          <div className="field">
            <label>{t.common.model}</label>
            <select defaultValue={models[0]}>
              {models.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </div>

          {fields.map((field) => (
            <div key={field.name} className="field">
              <label>{locale === 'zh' ? field.labelZh : field.labelEn}</label>
              {field.type === 'textarea' && (
                <textarea placeholder={field.placeholder} defaultValue="" />
              )}
              {field.type === 'text' && <input type="text" placeholder={field.placeholder} />}
              {field.type === 'select' && (
                <select>
                  {field.options?.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              )}
              {(field.type === 'upload' || field.type === 'upload-multi') && (
                <>
                  <div className="upload-zone">
                    <Upload size={24} style={{ marginBottom: 8, opacity: 0.6 }} />
                    <div>{t.common.upload}</div>
                    {field.uploadHint && (
                      <div style={{ fontSize: '0.8rem', marginTop: 8 }}>{field.uploadHint}</div>
                    )}
                  </div>
                  {field.type === 'upload-multi' && (
                    <div className="upload-grid">
                      {[1, 2, 3].map((n) => (
                        <div key={n} className="upload-thumb">
                          {locale === 'zh' ? `图 ${n}` : `Img ${n}`}
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          ))}
        </div>

        <div className="estimate-bar">
          <span>
            {t.common.estimatedPoints}: <strong>{estimatedPoints}</strong>
          </span>
          <button type="button" className="btn btn-primary" onClick={onGenerate} disabled={!onGenerate}>
            {t.common.generate}
          </button>
        </div>
      </div>
    </div>
  );
}
