import { z } from 'zod';
const id = z.number().int().min(1).max(2147483647);
export const pathId = z.coerce.number().int().min(1).max(2147483647);
const money = z.number().finite().min(0).max(9999999.99).multipleOf(0.01).nullable();
const focus = z.number().finite().min(0).max(5).multipleOf(0.001);
export const preferencesSchema = z
  .object({
    tagIds: z
      .array(id)
      .max(30)
      .transform((values) => [...new Set(values)]),
    budgetMin: money,
    budgetMax: money,
    budgetMode: z.enum(['strict', 'soft']),
    distanceLimitKm: z.number().finite().positive().max(20000).multipleOf(0.001).nullable(),
    origin: z
      .object({
        longitude: z.number().finite().min(-180).max(180),
        latitude: z.number().finite().min(-90).max(90),
      })
      .strict()
      .nullable(),
    weightMode: z.enum(['default', 'custom']),
    focusWeights: z
      .object({
        tourism: focus,
        environment: focus,
        transport: focus,
        accommodation: focus,
        price: focus,
      })
      .strict(),
  })
  .strict()
  .superRefine((p, context) => {
    if (p.budgetMin !== null && p.budgetMax !== null && p.budgetMin > p.budgetMax)
      context.addIssue({ code: 'custom', message: '预算下限不能高于上限' });
    if (p.distanceLimitKm !== null && !p.origin)
      context.addIssue({ code: 'custom', message: '有限距离需要出发地' });
    if (p.weightMode === 'custom' && Object.values(p.focusWeights).every((value) => value === 0))
      context.addIssue({ code: 'custom', message: '关注因素不能全零' });
  });
export const listSchema = z
  .object({
    page: z.coerce.number().int().min(1).max(10000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
    keyword: z.string().trim().max(100).default(''),
    tagId: pathId.optional(),
  })
  .strict();
export const favoriteSchema = z.object({ villageId: id }).strict();
export const demoLoginSchema = z
  .object({ mode: z.literal('demo'), demoKey: z.enum(['visitor-a', 'visitor-b']) })
  .strict();
export const wechatLoginSchema = z
  .object({
    mode: z.literal('wechat'),
    code: z
      .string()
      .min(1)
      .max(256)
      .regex(/^[a-zA-Z0-9_-]+$/),
  })
  .strict();
export const loginSchema = z.discriminatedUnion('mode', [demoLoginSchema, wechatLoginSchema]);
export const adminLoginSchema = z
  .object({ username: z.string().min(3).max(64), password: z.string().min(1).max(72) })
  .strict();
const avatarUrlSchema = z
  .string()
  .trim()
  .max(500)
  .refine((value) => {
    if (!value) return true;
    if (value.startsWith('/api/uploads/avatars/') && !value.includes('..')) return true;
    try {
      const parsed = new URL(value);
      return ['http:', 'https:'].includes(parsed.protocol) && !parsed.username && !parsed.password;
    } catch {
      return false;
    }
  }, '头像地址格式无效');

export const profileSchema = z
  .object({
    nickname: z.string().trim().min(1).max(50),
    avatar: avatarUrlSchema.optional(),
  })
  .strict();

export const avatarUploadSchema = z
  .object({
    dataUrl: z
      .string()
      .trim()
      .regex(/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/, '仅支持 JPG/PNG/WebP 图片'),
  })
  .strict();
export const villageUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    subtitle: z.string().max(200),
    introduction: z.string().max(5000),
    averageCost: z.number().finite().min(0).max(9999999.99).nullable(),
  })
  .strict();
export const resourceUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    description: z.string().max(5000),
    price: z.number().finite().min(0).max(9999999.99),
  })
  .strict();
export const grantSchema = z.object({ userId: id }).strict();
export const userStateSchema = z.object({ status: z.enum(['active', 'disabled']) }).strict();
