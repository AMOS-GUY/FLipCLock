import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

export function IconButton({
  icon,
  label,
  onClick,
  pressed,
  className,
  shortcut,
}: {
  icon: IconName;
  label: string;
  onClick: () => void;
  pressed?: boolean;
  className?: string;
  shortcut?: string;
}) {
  return (
    <button
      type="button"
      className={`icon-btn${className ? ' ' + className : ''}`}
      onClick={onClick}
      aria-label={label}
      aria-pressed={pressed}
      title={shortcut ? `${label} (${shortcut})` : label}
    >
      <Icon name={icon} />
    </button>
  );
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      className="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    />
  );
}

export function Row({ label, hint, children, id }: { label: string; hint?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <div className="row" id={id}>
      <div className="row-label">
        <span>{label}</span>
        {hint && <span className="hint">{hint}</span>}
      </div>
      <div className="row-control">{children}</div>
    </div>
  );
}

export function ToggleRow({ label, hint, checked, onChange, disabled }: { label: string; hint?: ReactNode; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <Row label={label} hint={hint}>
      <Switch checked={checked} onChange={onChange} label={label} disabled={disabled} />
    </Row>
  );
}

export function RangeRow({
  label,
  hint,
  value,
  min,
  max,
  step,
  onChange,
  format,
}: {
  label: string;
  hint?: ReactNode;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  format: (v: number) => string;
}) {
  return (
    <Row label={label} hint={hint}>
      <input type="range" min={min} max={max} step={step} value={value} aria-label={label} onChange={(e) => onChange(Number(e.target.value))} />
      <span className="range-value">{format(value)}</span>
    </Row>
  );
}

export function NumberField({ value, onChange, min, max, label, unit }: { value: number; onChange: (v: number) => void; min: number; max: number; label: string; unit?: string }) {
  const [draft, setDraft] = useState(String(value));
  const [lastValue, setLastValue] = useState(value);
  if (value !== lastValue) {
    setLastValue(value);
    setDraft(String(value));
  }
  const commit = () => {
    const n = Math.round(Number(draft));
    if (Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n)));
    else setDraft(String(value));
  };
  return (
    <>
      <input
        className="num-field"
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={draft}
        aria-label={label}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        }}
      />
      {unit && <span className="unit">{unit}</span>}
    </>
  );
}

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
}

/** Segmented radio group with a sliding thumb. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  small,
}: {
  options: SegmentOption<T>[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  small?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const thumb = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const root = ref.current;
    const t = thumb.current;
    if (!root || !t) return;
    const place = () => {
      const active = root.querySelector<HTMLElement>('button[aria-checked="true"]');
      if (!active) return;
      t.style.width = `${active.offsetWidth}px`;
      t.style.transform = `translateX(${active.offsetLeft}px)`;
    };
    place();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(place);
    ro.observe(root);
    return () => ro.disconnect();
  }, [value, options]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    e.stopPropagation();
    const i = options.findIndex((o) => o.value === value);
    const next = options[(i + (e.key === 'ArrowRight' ? 1 : -1) + options.length) % options.length];
    onChange(next.value);
    requestAnimationFrame(() => ref.current?.querySelector<HTMLElement>('button[aria-checked="true"]')?.focus());
  };

  return (
    <div ref={ref} className={`segmented${small ? ' small' : ''}`} role="radiogroup" aria-label={label} onKeyDown={onKey}>
      <span ref={thumb} className="segmented-thumb" aria-hidden="true" />
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          tabIndex={o.value === value ? 0 : -1}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Two-step destructive button: first click arms it, second click confirms. */
export function ConfirmButton({ label, confirmLabel, onConfirm }: { label: string; confirmLabel: string; onConfirm: () => void }) {
  const [armed, setArmed] = useState(false);
  if (!armed) {
    return (
      <Button variant="quiet" className="small" icon="trash" onClick={() => setArmed(true)}>
        {label}
      </Button>
    );
  }
  return (
    <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }} role="group" aria-label={confirmLabel}>
      <span className="caption-sub">{confirmLabel}</span>
      <Button className="small" onClick={() => { onConfirm(); setArmed(false); }}>
        Delete
      </Button>
      <Button variant="quiet" className="small" onClick={() => setArmed(false)}>
        Cancel
      </Button>
    </span>
  );
}

export function Button({
  children,
  onClick,
  variant,
  icon,
  disabled,
  label,
  className,
  title,
}: {
  children?: ReactNode;
  onClick: () => void;
  variant?: 'primary' | 'quiet';
  icon?: IconName;
  disabled?: boolean;
  label?: string;
  className?: string;
  title?: string;
}) {
  return (
    <button
      type="button"
      className={`btn${variant ? ' ' + variant : ''}${className ? ' ' + className : ''}`}
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={title}
    >
      {icon && <Icon name={icon} />}
      {children}
    </button>
  );
}
