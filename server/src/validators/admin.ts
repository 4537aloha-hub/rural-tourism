import { z } from 'zod';
import { listSchema } from './tourism.js';

const state = z.enum(['active', 'disabled']);
// 不用 multipleOf(1e-7)：Zod 3 的科学计数精度路径会误拒绝整数。
const coordinate = (min: number, max: number) =>
  z
    .number()
    .finite()
    .min(min)
    .max(max)
    .refine((v) => Math.abs(v * 1e7 - Math.round(v * 1e7)) < 1e-6, '坐标最多七位小数');
const money = z.number().finite().min(0).max(9999999.99).multipleOf(0.01);
const image = z
  .string()
  .max(500)
  .refine((v) => {
    if (v === '' || (/^\/static\/[\w./-]+$/.test(v) && !v.includes('..'))) return true;
    try {
      const url = new URL(v);
      return (
        url.protocol === 'https:' &&
        !!url.hostname &&
        !url.username &&
        !url.password &&
        !/\s/.test(v)
      );
    } catch {
      return false;
    }
  }, '图片须为 HTTPS 地址或 /static/ 路径');
export const adminListSchema = listSchema
  .omit({ tagId: true })
  .extend({ status: state.optional() })
  .strict();
export const villageFormSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    subtitle: z.string().max(200),
    address: z.string().trim().min(1).max(300),
    introduction: z.string().max(5000),
    cover: image,
    gallery: z.array(image).max(12),
    longitude: coordinate(-180, 180).nullable(),
    latitude: coordinate(-90, 90).nullable(),
    averageCost: money.nullable(),
    season: z.string().max(100),
    openingHours: z.string().max(100),
    tagIds: z
      .array(z.number().int().positive().max(2147483647))
      .max(30)
      .transform((v) => [...new Set(v)]),
    status: state,
  })
  .strict()
  .refine((value) => (value.longitude === null) === (value.latitude === null), {
    message: '经纬度须同时填写或同时留空待核实',
    path: ['latitude'],
  });
export const resourceFormSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    description: z.string().max(5000),
    price: money,
    unit: z.string().trim().min(1).max(100),
    status: state,
  })
  .strict();
export const administratorFormSchema = z
  .object({
    username: z.string().regex(/^[a-zA-Z][a-zA-Z0-9_-]{2,63}$/),
    nickname: z.string().trim().min(1).max(50),
    role: z.enum(['village_admin', 'system_admin']),
    password: z
      .string()
      .min(12)
      .max(72)
      .refine((v) => Buffer.byteLength(v, 'utf8') <= 72, '密码最多 72 字节'),
  })
  .strict();
export type AdminList = z.infer<typeof adminListSchema>;
export type VillageForm = z.infer<typeof villageFormSchema>;
export type ResourceForm = z.infer<typeof resourceFormSchema>;
export type AdministratorForm = z.infer<typeof administratorFormSchema>;
