export const number = (value, options) => new Intl.NumberFormat('en-US', options).format(value)
export const stable = (value) => value > 0 && value < 0.01
  ? '<0.01'
  : number(value, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const amount = (value, price, label, maxDigits) => {
  const decimals = Math.max(0, Math.min(maxDigits, Math.ceil(Math.log10(price / 0.0001))))
  const display = value > 0 && value < 10 ** -decimals
    ? `<${number(10 ** -decimals, { maximumFractionDigits: decimals })}`
    : number(value, { maximumFractionDigits: decimals })
  return `${display} ${label}`
}
