import { z } from 'zod';

export const orderCode = z.string().trim().toUpperCase().regex(/^IRZ-\d{6}$/);
export const guestTracking = z.object({ code: orderCode, phone4: z.string().regex(/^\d{4}$/) }).strict();
