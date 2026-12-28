import { describe, expect, it } from 'vitest';
import type { ClientCard, HubView, ShopCard } from '../src/contracts';
import { coinsLabel, formatCoins, purchaseChanges } from '../src/ui/text';

const client = (id: ClientCard['id'], name: string, missing: string[]): ClientCard =>
  ({ id, name, title: '', story: '', request: '', pay: 1, visits: 0, bestStars: null, missing, waitingFor: [], inProgress: false });
const item = (id: string, name: string, state: ShopCard['state']): ShopCard =>
  ({ id, name, description: '', price: 1, kind: 'tool', state, icon: 'brush' });
const view = (clients: ClientCard[], shop: ShopCard[]): HubView => ({ coins: 0, clients, shop, sound: true, unsaved: false });

describe('interface texts', () => {
  it('groups thousands without dots or commas', () => {
    expect([0, 999, 1000, 12345, 1234567].map(formatCoins)).toEqual(['0', '999', '1\u202f000', '12\u202f345', '1\u202f234\u202f567']);
    expect(coinsLabel(1)).toBe('1 moneda');
    expect(coinsLabel(0)).toBe('0 monedas');
  });

  it('announces what was bought and who can be served now', () => {
    const before = view(
      [client('nico', 'Nico', []), client('anselmo', 'Don Anselmo', ['Crema']), client('don-popi', 'Don Popi', ['Crema', 'Navaja'])],
      [item('cream', 'Crema', 'available'), item('roller', 'Rodillo frío', 'owned')]);
    const after = view(
      [client('nico', 'Nico', []), client('anselmo', 'Don Anselmo', []), client('don-popi', 'Don Popi', ['Navaja'])],
      [item('cream', 'Crema', 'owned'), item('roller', 'Rodillo frío', 'owned')]);
    expect(purchaseChanges(before, after)).toEqual({
      bought: ['cream'], message: '¡Crema en tu bandeja! Ya puedes atender a Don Anselmo.',
    });
  });

  it('does not announce someone who still has to wait for others', () => {
    const popi = (missing: string[]) => ({ ...client('don-popi', 'Don Popi', missing), waitingFor: ['Nico'] });
    const before = view([popi(['Crema'])], [item('cream', 'Crema', 'available')]);
    expect(purchaseChanges(before, view([popi([])], [item('cream', 'Crema', 'owned')])).message).toBe('¡Crema en tu bandeja!');
  });

  it('stays quiet when nothing was bought', () => {
    const same = view([client('nico', 'Nico', [])], [item('cream', 'Crema', 'unaffordable')]);
    expect(purchaseChanges(same, view(same.clients, [item('cream', 'Crema', 'available')]))).toEqual({ bought: [], message: null });
  });
});
