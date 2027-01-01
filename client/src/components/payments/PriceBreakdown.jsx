import { formatINR } from '../../utils/money';

export default function PriceBreakdown({
  basePrice = 0,
  boostAmount = 0,
  discountAmount = 0,
  discountPercent = 0,
  total,
}) {
  const finalTotal = total ?? Math.max(0, basePrice - boostAmount - discountAmount);

  return (
    <div className="breakdown">
      <div className="brow">
        <span>Base price</span>
        <b>{formatINR(basePrice)}</b>
      </div>

      {boostAmount > 0 && (
        <div className="brow">
          <span>New teacher boost</span>
          <b>-{formatINR(boostAmount)}</b>
        </div>
      )}

      {discountAmount > 0 && (
        <div className="brow">
          <span>Learner discount{discountPercent ? ` (${discountPercent}%)` : ''}</span>
          <b>-{formatINR(discountAmount)}</b>
        </div>
      )}

      <div className="brow brow--total">
        <span>Total</span>
        <b>{formatINR(finalTotal)}</b>
      </div>
    </div>
  );
}
