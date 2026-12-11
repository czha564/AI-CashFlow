function toNumber(x) {
  if (x == null) return 0;
  const n = typeof x === 'number' ? x : parseFloat(String(x));
  return Number.isFinite(n) ? n : 0;
}

function toNullableNumber(x) {
  if (x == null) return null;
  const n = typeof x === 'number' ? x : parseFloat(String(x));
  return Number.isFinite(n) ? n : null;
}

function getOutstandingAmount(p) {
  const amount = toNumber(p?.amount);
  const paidAmount = toNumber(p?.paid_amount);
  // PARTIAL：按未结算余额算（避免把已付部分重复计入未来压力/风险）
  if ((p?.status || '').toUpperCase() === 'PARTIAL') {
    return Math.max(amount - paidAmount, 0);
  }
  // 其他未付：默认按全额
  return amount;
}

function getPaidCashAmount(p) {
  // 现金流发生以实际支付金额为准（paid_amount 优先）
  const paidAmount = toNumber(p?.paid_amount);
  if (paidAmount > 0) return paidAmount;
  return toNumber(p?.amount);
}

module.exports = {
  toNumber,
  toNullableNumber,
  getOutstandingAmount,
  getPaidCashAmount
};

