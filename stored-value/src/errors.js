export class AppError extends Error {
  /**
   * @param {number} status HTTP status code
   * @param {string} code stable machine-readable code
   * @param {string} message safe, user-facing Chinese message
   */
  constructor(status, code, message) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
  }
}

export const badRequest = (message, code = 'BAD_REQUEST') => new AppError(400, code, message);
export const unauthorized = (message = '请先登录会员账户', code = 'UNAUTHORIZED') => new AppError(401, code, message);
export const forbidden = (message, code = 'FORBIDDEN') => new AppError(403, code, message);
export const notFound = (message = '记录不存在', code = 'NOT_FOUND') => new AppError(404, code, message);
export const conflict = (message, code = 'CONFLICT') => new AppError(409, code, message);
export const tooMany = (message, code = 'TOO_MANY_REQUESTS') => new AppError(429, code, message);
