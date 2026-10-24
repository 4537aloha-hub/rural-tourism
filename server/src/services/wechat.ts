import { z } from 'zod';
import { HttpError } from '../utils/errors.js';

export interface WechatIdentityProvider {
  exchange(code: string): Promise<string>;
}
const sessionSchema = z.object({
  openid: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/),
  session_key: z.string().min(1),
});

// 只信任固定的微信服务地址；响应、URL、code、密钥均不写日志。
export class WechatLoginProvider implements WechatIdentityProvider {
  constructor(
    private appId: string,
    private appSecret: string,
    private fetcher: typeof fetch = fetch,
  ) {}
  async exchange(code: string): Promise<string> {
    const url = new URL('https://api.weixin.qq.com/sns/jscode2session');
    url.search = new URLSearchParams({
      appid: this.appId,
      secret: this.appSecret,
      js_code: code,
      grant_type: 'authorization_code',
    }).toString();
    let payload: unknown;
    try {
      const response = await this.fetcher(url, {
        signal: AbortSignal.timeout(5000),
        redirect: 'error',
      });
      if (!response.ok) throw new Error('Upstream unavailable');
      payload = await response.json();
    } catch {
      throw new HttpError(503, '微信登录服务暂时不可用，请稍后重试');
    }
    const errorCode =
      typeof payload === 'object' && payload !== null && 'errcode' in payload
        ? payload.errcode
        : undefined;
    if (errorCode === 40029 || errorCode === 40163)
      throw new HttpError(401, '微信登录凭证无效或已使用，请重新登录');
    if (errorCode !== undefined && errorCode !== 0)
      throw new HttpError(503, '微信登录服务暂时不可用，请稍后重试');
    const session = sessionSchema.safeParse(payload);
    if (!session.success) throw new HttpError(503, '微信登录服务返回无效身份');
    // 当前不需要解密微信用户数据，不持久化或下发 session_key/unionid。
    return session.data.openid;
  }
}
