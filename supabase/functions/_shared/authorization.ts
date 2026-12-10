export type VerifyUser = (token: string) => Promise<{ id: string } | null>

export class AccessError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function requireUser(request: Request, verify: VerifyUser) {
  const bearer = /^Bearer ([^\s,]+)$/i.exec(request.headers.get('authorization') ?? '')
  const user = bearer ? await verify(bearer[1]) : null
  if (!user) throw new AccessError(401, 'Sign in to continue.')
  return user
}

export function requireSelf(callerId: string, requestedId: string) {
  if (requestedId !== callerId) throw new AccessError(403, 'Access denied.')
}
