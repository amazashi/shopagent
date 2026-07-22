import { Shuffle } from 'lucide-react';
import { ToggleField } from '../ecommerce/EcommerceFormFields';
import { useFeatureParameter } from '@/hooks/useFeatureParameters';

export function SeedField() {
  const [seed, setSeed] = useFeatureParameter<number>('seed', 123456);

  const randomize = () => {
    setSeed(Math.floor(Math.random() * 999999) + 1);
  };

  return (
    <div className="ws-ev-field">
      <label className="ws-ev-select-label">Seed</label>
      <div className="ws-ev-seed-row">
        <input
          type="range"
          className="ws-ev-seed-slider"
          min={1}
          max={999999}
          step={1}
          value={seed}
          onChange={(event) => setSeed(Number(event.target.value))}
        />
        <input
          type="number"
          className="ws-ev-seed-input"
          value={seed}
          onChange={(event) => setSeed(Number(event.target.value))}
        />
        <button type="button" className="ws-ev-seed-shuffle" aria-label="Randomize seed" onClick={randomize}>
          <Shuffle size={16} strokeWidth={1.75} />
        </button>
      </div>
    </div>
  );
}

export function FreeModeDurationField({ defaultValue = 5 }: { defaultValue?: number }) {
  const [value, setValue] = useFeatureParameter<number>('duration', defaultValue);

  return (
    <div className="ws-ev-field">
      <label className="ws-ev-select-label">Duration</label>
      <div className="ws-ev-duration-row">
        <input
          type="range"
          className="ws-ev-duration-slider"
          min={5}
          max={60}
          step={1}
          value={value}
          onChange={(event) => setValue(Number(event.target.value))}
        />
        <div className="ws-ev-duration-input-wrap">
          <input
            type="number"
            className="ws-ev-duration-input"
            min={5}
            max={60}
            value={value}
            onChange={(event) => setValue(Number(event.target.value))}
          />
          <span className="ws-ev-duration-unit">s</span>
        </div>
      </div>
    </div>
  );
}

const IMAGE_RESOLUTIONS = ['Standard', 'High Definition', 'Ultra HD'] as const;
const QUANTITY_OPTIONS = [1, 2, 3] as const;

export function ImageResolutionField({
  name = 'image-resolution',
  value,
  onChange,
}: {
  name?: string;
  value?: string;
  onChange?: (resolution: string) => void;
}) {
  const [internal, setInternal] = useFeatureParameter<string>(`imageResolution:${name}`, IMAGE_RESOLUTIONS[0]);
  const selected = value ?? internal;

  const selectResolution = (opt: string) => {
    if (value === undefined) setInternal(opt);
    onChange?.(opt);
  };

  return (
    <div className="ws-ev-field">
      <label className="ws-ev-select-label">Resolution</label>
      <div className="ws-ev-radio-row">
        {IMAGE_RESOLUTIONS.map((opt) => (
          <label key={opt} className="ws-ev-radio">
            <input
              type="radio"
              name={name}
              value={opt}
              checked={selected === opt}
              onChange={() => selectResolution(opt)}
            />
            <span className="ws-ev-radio-mark" />
            <span>{opt}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

export function QuantityField({
  value,
  onChange,
}: {
  value?: number;
  onChange?: (quantity: number) => void;
} = {}) {
  const [internal, setInternal] = useFeatureParameter<number>('quantity', 1);
  const selected = value ?? internal;

  const selectQuantity = (qty: number) => {
    if (value === undefined) setInternal(qty);
    onChange?.(qty);
  };

  return (
    <div className="ws-ev-quantity-field">
      <span className="ws-ev-select-label">Quantity</span>
      <div className="ws-ev-quantity-group" role="group" aria-label="Quantity">
        {QUANTITY_OPTIONS.map((qty) => (
          <button
            key={qty}
            type="button"
            className={`ws-ev-quantity-btn${selected === qty ? ' active' : ''}`}
            onClick={() => selectQuantity(qty)}
          >
            {qty}
          </button>
        ))}
      </div>
    </div>
  );
}

export function AiRewritingQuantityRow({
  quantity,
  onQuantityChange,
  rewriting,
  onRewritingChange,
  rewritingDisabled,
}: {
  quantity?: number;
  onQuantityChange?: (quantity: number) => void;
  rewriting?: boolean;
  onRewritingChange?: (enabled: boolean) => void;
  rewritingDisabled?: boolean;
} = {}) {
  return (
    <div className="ws-ev-rewrite-quantity-row">
      <ToggleField
        label="AI Rewriting"
        checked={rewriting}
        onChange={onRewritingChange}
        disabled={rewritingDisabled}
      />
      <QuantityField value={quantity} onChange={onQuantityChange} />
    </div>
  );
}
