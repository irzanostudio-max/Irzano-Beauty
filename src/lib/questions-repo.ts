import { randomBytes } from 'node:crypto';
import { and, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db, ensureReady } from '../db';
import { productQuestions, products } from '../db/schema';

export const QA_TOPICS = [
  'usage',
  'skin_type',
  'pregnancy',
  'pairing',
  'authenticity',
  'delivery',
  'other',
] as const;
export type QaTopic = (typeof QA_TOPICS)[number];

export const questionInputSchema = z.object({
  productId: z.string().trim().min(1).max(60),
  topic: z.enum(QA_TOPICS).default('other'),
  askerName: z.string().trim().min(2).max(60),
  questionText: z.string().trim().min(8).max(500),
});

export type QuestionInput = z.infer<typeof questionInputSchema>;

export interface PublishedQuestion {
  readonly id: string;
  readonly productId: string;
  readonly topic: QaTopic;
  readonly questionText: string;
  readonly maskedAsker: string;
  readonly answerText: string;
  readonly answeredAt: number | null;
  readonly responseMinutes: number | null;
  readonly createdAt: number;
}

export function maskAskerName(raw: string): string {
  const clean = raw.trim();
  if (!clean) return '***';
  const first = Array.from(clean)[0] ?? '';
  return `${first}***`;
}

function uid(): string {
  return `qa_${Date.now().toString(36)}${randomBytes(4).toString('hex')}`;
}

export async function submitQuestion(input: QuestionInput): Promise<{ id: string }> {
  await ensureReady();
  const [prod] = await db
    .select({ id: products.id, status: products.status })
    .from(products)
    .where(eq(products.id, input.productId))
    .limit(1);
  if (!prod || prod.status !== 'published') {
    throw new Error('unknown_product');
  }
  const id = uid();
  await db.insert(productQuestions).values({
    id,
    productId: input.productId,
    topic: input.topic,
    questionText: input.questionText.trim(),
    askerName: input.askerName.trim(),
    answerText: '',
    answeredBy: null,
    answeredAt: null,
    responseMinutes: null,
    status: 'pending',
    createdAt: Date.now(),
  });
  return { id };
}

export async function listPublishedQuestions(productId: string): Promise<{
  items: PublishedQuestion[];
  topicCounts: Record<string, number>;
}> {
  await ensureReady();
  const rows = await db
    .select()
    .from(productQuestions)
    .where(and(eq(productQuestions.productId, productId), eq(productQuestions.status, 'published')))
    .orderBy(desc(productQuestions.createdAt));

  const topicCounts: Record<string, number> = {};
  const items: PublishedQuestion[] = rows.map((r) => {
    const topic = (QA_TOPICS as readonly string[]).includes(r.topic) ? (r.topic as QaTopic) : 'other';
    topicCounts[topic] = (topicCounts[topic] ?? 0) + 1;
    return {
      id: r.id,
      productId: r.productId,
      topic,
      questionText: r.questionText,
      maskedAsker: maskAskerName(r.askerName),
      answerText: r.answerText,
      answeredAt: r.answeredAt ?? null,
      responseMinutes: r.responseMinutes ?? null,
      createdAt: r.createdAt,
    };
  });
  return { items, topicCounts };
}

export async function listAdminQuestions(statusFilter: 'pending' | 'published' | 'rejected' | 'all' = 'pending') {
  await ensureReady();
  const [countsRow] = await db
    .select({
      all: sql<number>`count(*)`,
      pending: sql<number>`count(case when ${productQuestions.status} = 'pending' then 1 end)`,
      published: sql<number>`count(case when ${productQuestions.status} = 'published' then 1 end)`,
      rejected: sql<number>`count(case when ${productQuestions.status} = 'rejected' then 1 end)`,
    })
    .from(productQuestions);

  const cond = statusFilter === 'all' ? undefined : eq(productQuestions.status, statusFilter);
  const rows = await db
    .select({
      id: productQuestions.id,
      productId: productQuestions.productId,
      topic: productQuestions.topic,
      questionText: productQuestions.questionText,
      askerName: productQuestions.askerName,
      answerText: productQuestions.answerText,
      answeredBy: productQuestions.answeredBy,
      answeredAt: productQuestions.answeredAt,
      responseMinutes: productQuestions.responseMinutes,
      status: productQuestions.status,
      createdAt: productQuestions.createdAt,
      productName: products.officialName,
      productSlug: products.slug,
    })
    .from(productQuestions)
    .leftJoin(products, eq(products.id, productQuestions.productId))
    .where(cond)
    .orderBy(desc(productQuestions.createdAt))
    .limit(100);

  return {
    rows,
    counts: {
      all: Number(countsRow?.all ?? 0),
      pending: Number(countsRow?.pending ?? 0),
      published: Number(countsRow?.published ?? 0),
      rejected: Number(countsRow?.rejected ?? 0),
    },
  };
}

export async function moderateQuestion(input: {
  id: string;
  status: 'published' | 'rejected' | 'pending';
  answerText: string;
  actorName: string;
}): Promise<boolean> {
  await ensureReady();
  const [existing] = await db
    .select()
    .from(productQuestions)
    .where(eq(productQuestions.id, input.id))
    .limit(1);
  if (!existing) return false;

  const now = Date.now();
  const cleanAnswer = input.answerText.trim().slice(0, 1500);
  if (input.status === 'published' && cleanAnswer.length < 3) {
    throw new Error('answer_required');
  }
  const responseMinutes =
    cleanAnswer.length >= 3
      ? Math.max(1, Math.round((now - existing.createdAt) / 60_000))
      : existing.responseMinutes;

  await db
    .update(productQuestions)
    .set({
      status: input.status,
      answerText: cleanAnswer,
      answeredBy: cleanAnswer ? input.actorName : existing.answeredBy,
      answeredAt: cleanAnswer ? now : existing.answeredAt,
      responseMinutes,
    })
    .where(eq(productQuestions.id, input.id));
  return true;
}
