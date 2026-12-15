import { expect, test } from 'vitest';
import { createClient } from '@libsql/client';
import { verifiedRating } from './verified-rating';
import { buildProductLd, type ProductLdInput } from './seo';
import { LANGS } from './types';
import { trust } from '../i18n/trust';

const item: ProductLdInput = {
  id:'fixture', name:'Test', brand:'Fixture', description:'', images:[], url:'/product/test',
  priceMin:25, priceMax:25, inStockBaku:false,
};

test('multiple deliveries count once and unrelated or undelivered reviews stay out of structured data', async () => {
  const db = createClient({url:'file::memory:'});
  try {
    await db.executeMultiple(`
      CREATE TABLE customers (id TEXT, email_verified INTEGER);
      CREATE TABLE reviews (product_id TEXT, customer_id TEXT, rating INTEGER, verified_purchase INTEGER DEFAULT 1, hidden INTEGER DEFAULT 0);
      CREATE TABLE orders (id TEXT, customer_id TEXT, status TEXT);
      CREATE TABLE order_items (order_id TEXT, product_id TEXT);
      INSERT INTO reviews(product_id,customer_id,rating) VALUES ('a','c1',5),('a','c2',1),('a','c3',2),('a','c4',4);
      INSERT INTO orders VALUES ('o1','c1','delivered'),('o2','c1','delivered'),('o3','c2','received'),('o4','c3','delivered'),('o5','c4','delivered');
      INSERT INTO order_items VALUES ('o1','a'),('o2','a'),('o3','a'),('o4','b'),('o5','a');
    `);
    const stats = await verifiedRating(db, 'a');
    expect(stats).toEqual({n:2, mean:4.5});
    expect(buildProductLd({...item,verifiedRating:stats},'').aggregateRating).toEqual({
      '@type':'AggregateRating', reviewCount:2, ratingValue:4.5,
    });
    expect(buildProductLd({...item,verifiedRating:await verifiedRating(db,'b')},'')).not.toHaveProperty('aggregateRating');
  } finally {
    db.close();
  }
});

test('an exhausted local product is never advertised as available', () => {
  expect(buildProductLd({...item,fulfillmentMode:'baku_stock',outOfStock:true},'').offers)
    .toMatchObject({availability:'https://schema.org/OutOfStock'});
});

test.each(LANGS)('trust content for %s includes official channels and captions', lang => {
  const c = trust(lang);
  expect(c.safety).toContain('e.customs.gov.az');
  expect(c.safety).toContain('Smart Customs');
  expect(c.returns).toContain('7');
  expect(c.notes).toHaveLength(3);
  expect(c.source).toContain('@euro_health_beauty_travel');
});
