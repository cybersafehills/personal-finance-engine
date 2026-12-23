// Words about reading a typed amount of money (lib/amount-input), shared by every
// form that asks for one. French must have the same shape, or tsc fails.
const en = {
  /** Under the field while typing: the amount as it will be used. */
  reading: (amount: string) => `Amount: ${amount}`,
  wholeOnly: (currency: string) => `${currency} has no decimals. Enter a whole number, like 5,000.`,
  unclear: "That can be read two ways. For thousands, type it without a comma or dot, like 5000. For cents, type two digits, like 5.00.",
};

const fr: typeof en = {
  reading: (amount) => `Montant : ${amount}`,
  wholeOnly: (currency) => `Pas de décimales en ${currency}. Saisissez un nombre entier, comme 5\u00a0000.`,
  unclear: "Ce montant peut se lire de deux façons. Pour des milliers, écrivez-le sans virgule ni point, comme 5000. Pour des centimes, mettez deux chiffres, comme 5,00.",
};

export default { en, fr };
