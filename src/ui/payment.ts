import type { Payment, Stars } from '../contracts';
import { countTo } from './coins';
import { coinIcon, h, starRow } from './dom';
import { coinsLabel, formatCoins } from './text';

export interface PaymentData {
  client: { name: string; thanks: string };
  payment: Payment;
  stars: Stars;
  /** Balance once paid. */
  coins: number;
}

/** Receipt for the final dialog. Appended to `root`, hidden until the first `show`. */
export function createPayment(root: HTMLElement): { show: (data: PaymentData) => void } {
  const block = h('section', { class: 'pay-block', 'aria-label': 'Cobro', hidden: true });
  root.append(block);
  let stop = () => {};

  const line = (className: string, label: (Node | string)[], amount: string) =>
    h('div', { class: `pay-line ${className}` }, h('dt', {}, ...label), h('dd', {}, amount));

  return {
    show({ client, payment, stars, coins }) {
      stop();
      const balance = h('span', { class: 'pay-number', 'aria-hidden': 'true' });
      block.replaceChildren(
        h('figure', { class: 'pay-thanks' },
          h('blockquote', {}, client.thanks),
          h('figcaption', {}, client.name)),
        h('dl', { class: 'pay-receipt' },
          line('', ['Pago ', starRow(stars)], `+${formatCoins(payment.base)}`),
          payment.tip > 0
            ? line('pay-tip', ['Propina por no irritar la piel'], `+${formatCoins(payment.tip)}`)
            : line('pay-no-tip', ['Propina: solo si la piel no se irrita'], '0'),
          !!payment.finds && line('pay-extra', ['Hallazgos especiales'], `+${formatCoins(payment.finds)}`),
          !!payment.combo && line('pay-extra', ['Propina por tu mejor racha'], `+${formatCoins(payment.combo)}`),
          line('pay-total', ['Total'], `+${formatCoins(payment.total)}`)),
        h('p', { class: 'pay-balance' },
          h('span', { 'aria-hidden': 'true' }, 'Tu saldo'),
          h('span', { class: 'pay-sum' }, coinIcon(), balance),
          h('span', { class: 'hub-sr' }, `Tu saldo: ${coinsLabel(coins)}`)));
      block.hidden = false;
      stop = countTo(balance, coins - payment.total, coins, 1400);
    },
  };
}
