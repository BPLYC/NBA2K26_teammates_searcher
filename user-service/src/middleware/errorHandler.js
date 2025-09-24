const logger = require('../utils/logger');

// 全局错误处理中间件
const errorHandler = (err, req, res, next) => {
  let error = { ...err };
  error.message = err.message;

  // 记录错误日志
  logger.logError(error, req);

  // Mongoose错误处理
  if (err.name === 'CastError') {
    const message = '资源未找到';
    error = {
      message,
      code: 'RESOURCE_NOT_FOUND',
      statusCode: 404
    };
  }

  // Mongoose重复键错误
  if (err.code === 11000) {
    let message = '数据重复';
    let field = '';
    
    if (err.keyPattern) {
      field = Object.keys(err.keyPattern)[0];
      if (field === 'openid') {
        message = '该微信账号已注册';
      } else if (field === 'phone') {
        message = '该手机号已被使用';
      }
    }
    
    error = {
      message,
      code: 'DUPLICATE_ENTRY',
      field,
      statusCode: 400
    };
  }

  // Mongoose验证错误
  if (err.name === 'ValidationError') {
    const message = Object.values(err.errors).map(val => val.message).join(', ');
    error = {
      message: `数据验证失败: ${message}`,
      code: 'VALIDATION_ERROR',
      statusCode: 400,
      details: err.errors
    };
  }

  // JWT错误
  if (err.name === 'JsonWebTokenError') {
    error = {
      message: '访问令牌无效',
      code: 'TOKEN_INVALID',
      statusCode: 401
    };
  }

  if (err.name === 'TokenExpiredError') {
    error = {
      message: '访问令牌已过期',
      code: 'TOKEN_EXPIRED',
      statusCode: 401
    };
  }

  // 权限错误
  if (err.name === 'UnauthorizedError') {
    error = {
      message: '访问被拒绝',
      code: 'ACCESS_DENIED',
      statusCode: 403
    };
  }

  // 请求限流错误
  if (err.name === 'TooManyRequestsError') {
    error = {
      message: '请求过于频繁，请稍后再试',
      code: 'RATE_LIMIT_EXCEEDED',
      statusCode: 429
    };
  }

  // 微信API错误
  if (err.name === 'WeChatAPIError') {
    error = {
      message: '微信服务异常',
      code: 'WECHAT_API_ERROR',
      statusCode: 502,
      details: err.details
    };
  }

  // 数据库连接错误
  if (err.name === 'MongoNetworkError' || err.name === 'MongoTimeoutError') {
    error = {
      message: '数据库连接异常',
      code: 'DATABASE_CONNECTION_ERROR',
      statusCode: 503
    };
  }

  // Redis连接错误
  if (err.name === 'RedisError' || err.code === 'ECONNREFUSED') {
    error = {
      message: '缓存服务异常',
      code: 'CACHE_SERVICE_ERROR',
      statusCode: 503
    };
  }

  // 文件上传错误
  if (err.name === 'MulterError') {
    let message = '文件上传失败';
    
    if (err.code === 'LIMIT_FILE_SIZE') {
      message = '文件大小超出限制';
    } else if (err.code === 'LIMIT_FILE_COUNT') {
      message = '文件数量超出限制';
    } else if (err.code === 'LIMIT_UNEXPECTED_FILE') {
      message = '不支持的文件类型';
    }
    
    error = {
      message,
      code: 'FILE_UPLOAD_ERROR',
      statusCode: 400
    };
  }

  // 业务逻辑错误
  if (err.name === 'BusinessError') {
    error = {
      message: err.message,
      code: err.code || 'BUSINESS_ERROR',
      statusCode: err.statusCode || 400,
      details: err.details
    };
  }

  // 默认错误
  const statusCode = error.statusCode || 500;
  const message = error.message || '服务器内部错误';
  const code = error.code || 'INTERNAL_SERVER_ERROR';

  // 构建错误响应
  const errorResponse = {
    error: message,
    code,
    timestamp: new Date().toISOString(),
    path: req.originalUrl,
    method: req.method
  };

  // 开发环境返回详细错误信息
  if (process.env.NODE_ENV === 'development') {
    errorResponse.stack = err.stack;
    if (error.details) {
      errorResponse.details = error.details;
    }
  }

  // 添加请求ID（如果存在）
  if (req.requestId) {
    errorResponse.requestId = req.requestId;
  }

  // 添加用户ID（如果存在）
  if (req.user && req.user._id) {
    errorResponse.userId = req.user._id;
  }

  res.status(statusCode).json(errorResponse);
};

// 404错误处理
const notFoundHandler = (req, res, next) => {
  const error = new Error(`接口不存在 - ${req.originalUrl}`);
  error.statusCode = 404;
  error.code = 'NOT_FOUND';
  next(error);
};

// 异步错误包装器
const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

// 业务错误类
class BusinessError extends Error {
  constructor(message, code = 'BUSINESS_ERROR', statusCode = 400, details = null) {
    super(message);
    this.name = 'BusinessError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

// 微信API错误类
class WeChatAPIError extends Error {
  constructor(message, details = null) {
    super(message);
    this.name = 'WeChatAPIError';
    this.details = details;
  }
}

module.exports = {
  errorHandler,
  notFoundHandler,
  asyncHandler,
  BusinessError,
  WeChatAPIError
};