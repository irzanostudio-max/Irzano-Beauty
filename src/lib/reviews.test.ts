import { beforeEach, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import { client } from '../db';
import { claimOrder } from './customer';
import { maskAuthor, photoKeys, preparePhoto, reviewPage, saveReview, toggleVote } from './reviews';
import { verifiedRating, verifiedRatingMap } from './verified-rating';

vi.mock('../db', async () => {
  const { createClient } = await import('@libsql/client');
  const { migrate } = await import('../db/migrate');
  const client = createClient({ url: ':memory:' });
  await migrate(client);
  return { client, ensureReady: async () => {} };
});

const base = { id:'u1',product:'serum',body:'Sample feedback',rating:4,profile:'dry' as const,
  name:'Test Member',variant:'sample',photos:['u/reviews/one.webp','u/reviews/two.webp'] };

beforeEach(async () => {
  await client.executeMultiple(`
    DELETE FROM review_votes; DELETE FROM reviews; DELETE FROM order_items; DELETE FROM orders;
    DELETE FROM customers; DELETE FROM customer_limits; DELETE FROM products;
    INSERT INTO products(id,slug,brand_key,title,official_name,category,created_at,updated_at)
      VALUES ('serum','serum','brand','test','test','skin',1,1);
    INSERT INTO customers(id,email,password_hash,created_at,email_verified)
      VALUES ('u1','u1@example.test','',1,1),('u2','u2@example.test','',1,0);
    INSERT INTO orders(id,code,status,customer_name,phone,created_at,updated_at)
      VALUES ('o','IRZ-123456','delivered','Test','+994501234567',1,1);
    INSERT INTO order_items(id,order_id,product_id) VALUES ('item','o','serum');
  `);
});

it('requires verified community email or actual delivery and supports guest purchase verification',async () => {
  expect(await saveReview(client,{...base,id:'u2'})).toBe(false);
  expect(await claimOrder('u2','IRZ-123456','4567','unrelated')).toBe(false);
  expect(await claimOrder('u2','IRZ-123456','4567','serum')).toBe(true);
  expect(await claimOrder('u1','IRZ-123456','4567','serum')).toBe(false);
  expect(await saveReview(client,{...base,id:'u2',rating:5,photos:[]})).toBe(true);
  expect(await saveReview(client,base)).toBe(true);
  const verified = await reviewPage(client,'serum','u2',new URLSearchParams('verified=1'));
  expect(verified.rows.length).toBe(1);
  expect(verified.rows[0].verified_purchase).toBe(1);
  expect(verified.mean).toBe(4.5);
  expect((await verifiedRatingMap(client)).get('serum')).toEqual({n:2,mean:4.5});
  const photos = await reviewPage(client,'serum','u1',new URLSearchParams('stars=4&skin=dry&photo=1&sort=high'));
  expect(photos.rows[0]).toMatchObject({author_name:'Test M.',verified_purchase:0});
  expect(photos.gallery.map(x => x.key)).toEqual(base.photos);
  expect(photos.photoCount).toBe(1);
});

it('stores one updated review, votes once per voter and excludes hidden reviews everywhere',async () => {
  await saveReview(client,base);
  await saveReview(client,{...base,rating:5});
  const {rows,total} = await reviewPage(client,'serum','u1',new URLSearchParams());
  expect(total).toBe(1);
  const key = Number(rows[0].reference);
  expect(await toggleVote(client,'u2','serum',key)).toEqual({voted:true,count:1});
  expect(await toggleVote(client,'u1','serum',key)).toEqual({voted:true,count:2});
  expect(await toggleVote(client,'u2','serum',key)).toEqual({voted:false,count:1});
  expect((await client.execute('SELECT voter_key FROM review_votes')).rows[0].voter_key).not.toBe('u1');
  await client.execute('UPDATE reviews SET hidden=1');
  expect(await toggleVote(client,'u2','serum',key)).toBeNull();
  expect(await saveReview(client,base)).toBe(false);
  expect((await verifiedRating(client,'serum')).n).toBe(0);
});

it('preserves legacy keys and never displays email or markup as an author', async () => {
  expect(maskAuthor('person@example.test')).toBe('');
  expect(maskAuthor('Test <b>')).toBe('');
  expect(photoKeys({photo_key:'u/reviews/one.webp',photos_json:'[]'})).toEqual(['u/reviews/one.webp']);
  expect(await saveReview(client,{...base,photos:['u/reviews/../one.webp']})).toBe(false);
  expect(await saveReview(client,{...base,photos:Array(5).fill('u/reviews/t.webp')})).toBe(false);
});

it('checks the decoded format against MIME and produces a 640px WebP derivative',async () => {
  const png = new Uint8Array(await sharp({create:{width:760,height:90,channels:3,background:'white'}}).png().toBuffer());
  const image = await preparePhoto(new File([png],'a.png',{type:'image/png'}));
  expect(await sharp(image.bytes).metadata()).toMatchObject({format:'webp',width:640});
  await expect(preparePhoto(new File([png],'a.jpg',{type:'image/jpeg'}))).rejects.toThrow();
  await expect(preparePhoto(new File(['invalid'],'a.png',{type:'image/png'}))).rejects.toThrow();
});
