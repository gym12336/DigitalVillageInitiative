// 签发/校验 JWT。载荷只存 { userId }，有效期 7 天。
// secret 显式传入（由调用方从 .env 注入），便于测试且不隐式依赖全局。
import jwt from 'jsonwebtoken'

const EXPIRES_IN = '7d'

/** 签发 token。可传入 expiresIn 覆盖默认 7d，用于测试过期场景。 */
export function signToken(userId, secret, expiresIn = EXPIRES_IN) {
  if (!secret) throw new Error('signToken: secret 缺失')
  return jwt.sign({ userId }, secret, { expiresIn })
}

/**
 * 校验 token。成功返回 { userId }；签名错/格式错抛错，调用方捕获后转 401。
 * 过期 token 返回 null 而非抛错，调用方可据此区分"已过期"与"签名/格式非法"两类失败。
 */
export function verifyToken(token, secret) {
  if (!secret) throw new Error('verifyToken: secret 缺失')
  try {
    const payload = jwt.verify(token, secret)
    return { userId: payload.userId }
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) return null
    throw err
  }
}
