import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { TourismRepository, type UserRecord } from '../repositories/tourism.js';
import { HttpError } from '../utils/errors.js';
import type { User } from '../types/tourism.js';
import type { WechatIdentityProvider } from './wechat.js';
export const publicUser = (user: UserRecord): User => ({
  id: user.id,
  nickname: user.nickname,
  avatar: user.avatar,
  role: user.role,
  authMode: user.authMode,
});
export class AuthService {
  private dummyHash = bcrypt.hash('unusable-placeholder', 12);
  constructor(
    private repository: TourismRepository,
    private secret: string,
    private demoEnabled: boolean,
    private wechatProvider?: WechatIdentityProvider,
  ) {}
  private issue(user: UserRecord) {
    if (user.status !== 'active') throw new HttpError(401, '身份不可用');
    const token = jwt.sign({}, this.secret, {
      algorithm: 'HS256',
      subject: String(user.id),
      issuer: 'rural-tourism-api',
      audience: 'rural-tourism-client',
      expiresIn: '1h',
    });
    return { token, expiresIn: 3600, user: publicUser(user) };
  }
  async demo(key: string) {
    if (!this.demoEnabled) throw new HttpError(403, '当前环境未启用演示登录');
    const user = await this.repository.demoUser(key);
    if (!user || user.role !== 'tourist' || user.authMode !== 'demo')
      throw new HttpError(401, '演示身份尚未初始化');
    return this.issue(user);
  }
  async wechat(code: string) {
    if (!this.wechatProvider) throw new HttpError(403, '当前环境未启用微信登录');
    const openid = await this.wechatProvider.exchange(code);
    return this.issue(await this.repository.wechatUser(openid));
  }
  async admin(username: string, password: string) {
    const credential = await this.repository.credential(username);
    const matches = await bcrypt.compare(
      password,
      credential?.password_hash ?? (await this.dummyHash),
    );
    const user = credential ? await this.repository.user(credential.user_id) : undefined;
    if (!matches || !user || user.role === 'tourist' || user.authMode !== 'password')
      throw new HttpError(401, '账号或密码错误');
    return this.issue(user);
  }
  async authenticate(header: string | undefined) {
    const match = /^Bearer ([^\s]+)$/.exec(header ?? '');
    if (!match) throw new HttpError(401, '请先登录');
    let id: number;
    try {
      const payload = jwt.verify(match[1]!, this.secret, {
        algorithms: ['HS256'],
        issuer: 'rural-tourism-api',
        audience: 'rural-tourism-client',
      });
      if (
        typeof payload === 'string' ||
        typeof payload.sub !== 'string' ||
        !/^[1-9]\d*$/.test(payload.sub)
      )
        throw new Error('Invalid subject');
      id = Number(payload.sub);
      if (!Number.isInteger(id) || id > 2147483647) throw new Error('Invalid subject');
    } catch {
      throw new HttpError(401, '登录已失效，请重新登录');
    }
    const user = await this.repository.user(id);
    if (!user || user.status !== 'active' || (user.authMode === 'demo' && !this.demoEnabled))
      throw new HttpError(401, '身份已失效');
    return publicUser(user);
  }
}
