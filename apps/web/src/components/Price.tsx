import { formatToman } from '@avajeh/shared';

export function Price({ price, final, size = 'md' }: { price: number; final: number; size?: 'md' | 'lg' }) {
  return (
    <span className={`price price-${size}`}>
      {final < price && <s className="muted">{formatToman(price)}</s>}
      <strong>{formatToman(final)}</strong> <span className="unit">تومان</span>
    </span>
  );
}
