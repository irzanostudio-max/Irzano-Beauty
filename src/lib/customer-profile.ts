import { client, ensureReady } from '../db';
import { composeDisplayName } from './customer-input';

/**
 * Customer self-service profile writes. Every function is scoped to the authenticated customer id
 * resolved from the session cookie by `customer()` — callers never pass an id from the request body.
 */

export interface ProfileFields {
  firstName: string;
  lastName: string;
  phone: string;
}

/** Updates the editable profile fields and keeps `display_name` in sync with the name parts. */
export async function updateProfile(id: string, fields: ProfileFields): Promise<void> {
  await ensureReady();
  const display = composeDisplayName(fields.firstName, fields.lastName);
  await client.execute({
    sql: `UPDATE customers SET first_name=?, last_name=?, phone=?,
            display_name=CASE WHEN ?<>'' OR first_name<>'' OR last_name<>'' THEN ? ELSE display_name END
          WHERE id=?`,
    args: [fields.firstName, fields.lastName, fields.phone, display, display, id],
  });
}

/**
 * Points the customer's avatar at a freshly persisted key and returns the previous key (if any) so the
 * caller can delete the orphan only AFTER the new one is committed. Never deletes here.
 */
export async function setAvatarKey(id: string, key: string): Promise<string> {
  await ensureReady();
  const tx=await client.transaction('write');
  try {
    const [row]=(await tx.execute({sql:'SELECT avatar_key FROM customers WHERE id=?',args:[id]})).rows;
    if (!row) throw Error('account unavailable');
    await tx.execute({sql:'UPDATE customers SET avatar_key=? WHERE id=?',args:[key,id]});
    await tx.commit();
    return String(row.avatar_key || '')===key ? '' : String(row.avatar_key || '');
  } finally {tx.close()}
}

export async function clearAvatar(id:string) {return setAvatarKey(id,'')}

export async function setNotifyPrefs(id: string, order: boolean, marketing: boolean): Promise<void> {
  await ensureReady();
  await client.execute({
    sql: 'UPDATE customers SET notify_order=?, notify_marketing=? WHERE id=?',
    args: [order ? 1 : 0, marketing ? 1 : 0, id],
  });
}

export async function setLocalePref(id: string, locale: string): Promise<void> {
  await ensureReady();
  await client.execute({ sql: 'UPDATE customers SET locale=? WHERE id=?', args: [locale, id] });
}
