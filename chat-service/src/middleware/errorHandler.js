const { validationResult } = require('express-validator');
const logger = require('../utils/logger');

/**
 * 请求验证中间件
 */
const validateRequest = (req, res, next) => {
  const errors = validationResult(req);
  
  if (!errors.isEmpty()) {
    const errorMessages = errors.array().map(error => ({
      field: error.path || error.param,
      message: error.msg,
      value: error.value
    }));

    logger.warn('请求验证失败', {
      userId: req.user?.userId,
      path: req.path,
      method: req.method,
      errors: errorMessages,
      body: req.body,
      query: req.query,
      params: req.params
    });

    return res.status(400).json({
      success: false,
      message: '请求参数验证失败',
      code: 'VALIDATION_ERROR',
      errors: errorMessages
    });
  }

  next();
};

/**
 * 全局错误处理中间件
 */
const handle = (error, req, res, next) => {
  // 记录错误日志
  logger.error('服务器错误', {
    error: error.message,
    stack: error.stack,
    userId: req.user?.userId,
    path: req.path,
    method: req.method,
    body: req.body,
    query: req.query,
    params: req.params,
    ip: req.ip,
    userAgent: req.get('User-Agent')
  });

  // 数据库连接错误
  if (error.name === 'MongoError' || error.name === 'MongooseError') {
    return res.status(500).json({
      success: false,
      message: '数据库连接异常',
      code: 'DATABASE_ERROR'
    });
  }

  // MongoDB验证错误
  if (error.name === 'ValidationError') {
    const validationErrors = Object.values(error.errors).map(err => ({
      field: err.path,
      message: err.message,
      value: err.value
    }));

    return res.status(400).json({
      success: false,
      message: '数据验证失败',
      code: 'MONGOOSE_VALIDATION_ERROR',
      errors: validationErrors
    });
  }

  // MongoDB重复键错误
  if (error.code === 11000) {
    const field = Object.keys(error.keyPattern)[0];
    return res.status(409).json({
      success: false,
      message: `${field}已存在`,
      code: 'DUPLICATE_KEY_ERROR',
      field: field
    });
  }

  // MongoDB转换错误
  if (error.name === 'CastError') {
    return res.status(400).json({
      success: false,
      message: `无效的${error.path}格式`,
      code: 'CAST_ERROR',
      field: error.path
    });
  }

  // JWT相关错误
  if (error.name === 'JsonWebTokenError') {
    return res.status(401).json({
      success: false,
      message: '认证令牌无效',
      code: 'INVALID_TOKEN'
    });
  }

  if (error.name === 'TokenExpiredError') {
    return res.status(401).json({
      success: false,
      message: '认证令牌已过期',
      code: 'TOKEN_EXPIRED'
    });
  }

  // Redis连接错误
  if (error.code === 'ECONNREFUSED' && error.port === parseInt(process.env.REDIS_PORT)) {
    return res.status(500).json({
      success: false,
      message: 'Redis连接失败',
      code: 'REDIS_CONNECTION_ERROR'
    });
  }

  // 文件上传错误
  if (error.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({
      success: false,
      message: '文件大小超出限制',
      code: 'FILE_TOO_LARGE'
    });
  }

  if (error.code === 'LIMIT_FILE_COUNT') {
    return res.status(413).json({
      success: false,
      message: '文件数量超出限制',
      code: 'TOO_MANY_FILES'
    });
  }

  // 速率限制错误
  if (error.status === 429) {
    return res.status(429).json({
      success: false,
      message: '请求过于频繁，请稍后再试',
      code: 'RATE_LIMIT_EXCEEDED'
    });
  }

  // 权限相关错误
  if (error.status === 403) {
    return res.status(403).json({
      success: false,
      message: '权限不足',
      code: 'FORBIDDEN'
    });
  }

  // 资源不存在错误
  if (error.status === 404) {
    return res.status(404).json({
      success: false,
      message: '请求的资源不存在',
      code: 'NOT_FOUND'
    });
  }

  // 业务逻辑错误
  if (error.isOperational) {
    return res.status(error.statusCode || 400).json({
      success: false,
      message: error.message,
      code: error.code || 'BUSINESS_ERROR'
    });
  }

  // 自定义错误
  if (error.status && error.message) {
    return res.status(error.status).json({
      success: false,
      message: error.message,
      code: error.code || 'CUSTOM_ERROR'
    });
  }

  // 默认服务器错误
  res.status(500).json({
    success: false,
    message: process.env.NODE_ENV === 'production' ? '服务器内部错误' : error.message,
    code: 'INTERNAL_SERVER_ERROR',
    ...(process.env.NODE_ENV !== 'production' && { stack: error.stack })
  });
};

/**
 * 404错误处理中间件
 */
const notFound = (req, res) => {
  logger.warn('404错误', {
    path: req.path,
    method: req.method,
    ip: req.ip,
    userAgent: req.get('User-Agent'),
    userId: req.user?.userId
  });

  res.status(404).json({
    success: false,
    message: '请求的资源不存在',
    code: 'NOT_FOUND',
    path: req.originalUrl,
    method: req.method,
    timestamp: new Date().toISOString()
  });
};

/**
 * 异步错误包装器
 */
const asyncHandler = (fn) => {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};

/**
 * 创建业务错误
 */
class BusinessError extends Error {
  constructor(message, statusCode = 400, code = 'BUSINESS_ERROR') {
    super(message);
    this.name = 'BusinessError';
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

/**
 * WebSocket错误处理
 */
const handleSocketError = (socket, error) => {
  logger.error('WebSocket错误', {
    error: error.message,
    stack: error.stack,
    socketId: socket.id,
    userId: socket.user?.userId,
    ip: socket.handshake.address,
    userAgent: socket.handshake.headers['user-agent']
  });

  // 向客户端发送错误信息
  socket.emit('error', {
    success: false,
    message: error.message || '服务器内部错误',
    code: error.code || 'SOCKET_ERROR',
    timestamp: new Date().toISOString()
  });
};

/**
 * 验证MongoDB ObjectId格式
 */
const validateObjectId = (id, fieldName = 'ID') => {
  const mongoose = require('mongoose');
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new BusinessError(`无效的${fieldName}格式`, 400, 'INVALID_OBJECT_ID');
  }
};

/**
 * 验证UUID格式
 */
const validateUUID = (id, fieldName = 'ID') => {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!uuidRegex.test(id)) {
    throw new BusinessError(`无效的${fieldName}格式`, 400, 'INVALID_UUID');
  }
};

module.exports = {
  validateRequest,
  handle,
  notFound,
  asyncHandler,
  BusinessError,
  handleSocketError,
  validateObjectId,
  validateUUID
};