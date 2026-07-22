const IMAGE_TYPE_OPTIONS = {
  left: [
    { id: 'main-image', label: 'Main Image', defaultOn: true, promptText: 'Create a clean hero product image with the product centered, visually dominant, and presented on an uncluttered commercial background.' },
    { id: 'usage-scenarios', label: 'Usage Scenarios', defaultOn: true, promptText: 'Show the product in a realistic usage scenario with the intended audience and use context clearly visible.' },
    { id: 'detail-shots', label: 'Detail Shots', defaultOn: false, promptText: 'Create close-up views that clearly show important product details, materials, textures, and functional parts.' },
    { id: 'size-chart', label: 'Size Chart', defaultOn: false, promptText: 'Create a clear and readable size or dimension chart using only measurements supplied by the user.' },
    { id: 'craftsmanship', label: 'Craftsmanship Details', defaultOn: false, promptText: 'Highlight construction quality, manufacturing details, stitching, finishing, or other relevant craftsmanship.' },
    { id: 'ingredients', label: 'Ingredients', defaultOn: false, promptText: 'Present the supplied ingredients or material composition clearly without inventing ingredients, effects, or certifications.' },
    { id: 'recommendations', label: 'Recommendations', defaultOn: false, promptText: 'Create a recommendation image showing suitable use, pairing, selection, or purchase guidance based on supplied facts.' },
  ],
  right: [
    { id: 'key-selling-points', label: 'Key Selling Points', defaultOn: true, promptText: 'Visualize the product core selling points with concise, readable callouts grounded in the supplied product information.' },
    { id: 'multi-angle', label: 'Multi-angle Views', defaultOn: true, promptText: 'Show the same product consistently from multiple useful viewing angles in one commercial composition.' },
    { id: 'brand-story', label: 'Brand Story', defaultOn: false, promptText: 'Communicate the supplied brand background, values, identity, and product relationship without inventing brand claims.' },
    { id: 'specifications', label: 'Specifications', defaultOn: false, promptText: 'Present supplied specifications such as model, material, capacity, dimensions, or compatibility in a structured layout.' },
    { id: 'before-after', label: 'Before & After', defaultOn: false, promptText: 'Create a truthful before-and-after comparison based only on supplied evidence, without exaggerated or unsupported results.' },
    { id: 'after-sales', label: 'After-sales Service', defaultOn: false, promptText: 'Illustrate supplied warranty, support, return, delivery, or after-sales commitments in a trustworthy service graphic.' },
    { id: 'product-series', label: 'Product Series', defaultOn: false, promptText: 'Show the supplied product family, variants, colors, models, or series relationships with consistent product identity.' },
  ],
} as const;

export type ImageTypeOption = {
  id: string;
  label: string;
  defaultOn: boolean;
  promptText: string;
};

export function getAllImageTypeOptions(): ImageTypeOption[] {
  return [...IMAGE_TYPE_OPTIONS.left, ...IMAGE_TYPE_OPTIONS.right].map((item) => ({
    id: item.id,
    label: item.label,
    defaultOn: item.defaultOn,
    promptText: item.promptText,
  }));
}

export function getImageTypeInstructions(labels: string[]) {
  const selected = new Set(labels);
  return getAllImageTypeOptions()
    .filter((option) => selected.has(option.label))
    .map((option) => ({
      id: option.id,
      imageType: option.label,
      instruction: option.promptText,
    }));
}

export function getDefaultImageTypeLabels(): string[] {
  return getAllImageTypeOptions().filter((o) => o.defaultOn).map((o) => o.label);
}

function ImageTypeToggle({
  id,
  label,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="ws-ev-image-type-item">
      <span className="ws-ev-image-type-label">{label}</span>
      <label className="ws-ev-toggle ws-ev-toggle--compact" htmlFor={id}>
        <input
          id={id}
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span className="ws-ev-toggle-track" />
      </label>
    </div>
  );
}

export function ImageTypeField({
  selectedLabels,
  onChange,
}: {
  /** Selected type labels (English labels matching options) */
  selectedLabels?: string[];
  onChange?: (labels: string[]) => void;
} = {}) {
  const all = getAllImageTypeOptions();
  const selected = new Set(
    selectedLabels ?? all.filter((o) => o.defaultOn).map((o) => o.label),
  );

  const toggle = (label: string, on: boolean) => {
    const next = new Set(selected);
    if (on) next.add(label);
    else next.delete(label);
    onChange?.(all.filter((option) => next.has(option.label)).map((option) => option.label));
  };

  return (
    <div className="ws-ev-field ws-ev-image-type-field">
      <label className="ws-ev-select-label">Image Type ({selected.size} images)</label>
      <div className="ws-ev-image-type-panel">
        <div className="ws-ev-image-type-grid">
          <div className="ws-ev-image-type-col">
            {IMAGE_TYPE_OPTIONS.left.map((item) => (
              <ImageTypeToggle
                key={item.id}
                id={item.id}
                label={item.label}
                checked={selected.has(item.label)}
                onChange={(on) => toggle(item.label, on)}
              />
            ))}
          </div>
          <div className="ws-ev-image-type-col">
            {IMAGE_TYPE_OPTIONS.right.map((item) => (
              <ImageTypeToggle
                key={item.id}
                id={item.id}
                label={item.label}
                checked={selected.has(item.label)}
                onChange={(on) => toggle(item.label, on)}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
