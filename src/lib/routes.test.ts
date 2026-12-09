import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fromUrl, toUrl } from './routes.ts';
import type { Screen } from '../ui/types.ts';

describe('routes', () => {
  it('every screen has its own address and comes back as the same screen', () => {
    const screens: Screen[] = [{ name: 'today' }, { name: 'today', filter: 'late' }, { name: 'orders' }, { name: 'orders', filter: 'ready' }, { name: 'order', id: 12 },
      { name: 'customers' }, { name: 'customers', query: 'priya' }, { name: 'customer', id: 3 }, { name: 'money' }, { name: 'ask' }, { name: 'catalogue' }, { name: 'showroom' },
      { name: 'settings' }, { name: 'preview' }, { name: 'more' }];
    for (const sc of screens) {
      const url = toUrl(sc, ''), [path, search = ''] = url.split('?');
      assert.deepEqual(fromUrl(path, search ? '?' + search : ''), sc, url);
    }
    assert.equal(toUrl({ name: 'order', id: 12 }, ''), '/app/orders/12');
    assert.equal(toUrl({ name: 'money' }, ''), '/app/money');
  });
  it('the sample flag rides along on every address', () => {
    assert.equal(toUrl({ name: 'orders' }, '?sample'), '/app/orders?sample=');
    assert.equal(toUrl({ name: 'order', id: 4 }, '?demo&lang=en'), '/app/orders/4?demo=&lang=en');
  });
  it('anything else is not an app address; unknown app paths fall back to Today; bad ids do not crash', () => {
    assert.equal(fromUrl('/', ''), undefined);
    assert.equal(fromUrl('/about', ''), undefined);
    assert.deepEqual(fromUrl('/app/nonsense', ''), { name: 'today' });
    assert.deepEqual(fromUrl('/app/orders/abc', ''), { name: 'orders' });
    assert.deepEqual(fromUrl('/app/orders/-5', ''), { name: 'orders' });
  });
});

it('organization setup keeps the chosen preview when reopened', () => {
  for (const section of ['branches', 'uniforms'] as const) {
    const url = new URL(toUrl({ name: 'preview', section }, '?sample&lang=en'), 'https://example.com');
    assert.deepEqual(fromUrl(url.pathname, url.search), { name: 'preview', section });
    assert.equal(url.searchParams.has('sample'), true);
  }
});
