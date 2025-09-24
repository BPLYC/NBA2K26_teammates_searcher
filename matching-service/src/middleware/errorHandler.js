const logger = require('../utils/logger');

/**
 * 自定义业务错误类
 */
class BusinessError extends Error {
  constructor(message, statusCode = 400, code = null) {
    super(message);
    this.name = 'BusinessError';
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

/**
 * 匹配相关错误类
 */
class MatchingError extends BusinessError {
  constructor(message, statusCode = 400) {
    super(message, statusCode, 'MATCHING_ERROR');
    this.name = 'MatchingError';
  }
}

/**
 * 队伍相关错误类
 */
class TeamError extends BusinessError {
  constructor(message, statusCode = 400) {
    super(message, statusCode, 'TEAM_ERROR');
    this.name = 'TeamError';
  }
}

/**
 * 验证错误类
 */
class ValidationError extends BusinessError {
  constructor(message, errors = []) {
    super(message, 400, 'VALIDATION_ERROR');
    this.name = 'ValidationError';
    this.errors = errors;
  }
}

/**
 * 权限错误类
 */
class AuthorizationError extends BusinessError {
  constructor(message = '权限不足') {
    super(message, 403, 'AUTHORIZATION_ERROR');
    this.name = 'AuthorizationError';
  }
}

/**
 * 资源未找到错误类
 */
class NotFoundError extends BusinessError {
  constructor(resource = '资源') {
    super(`${resource}未找到`, 404, 'NOT_FOUND_ERROR');
    this.name = 'NotFoundError';
  }
}

/**
 * 冲突错误类
 */
class ConflictError extends BusinessError {
  constructor(message) {
    super(message, 409, 'CONFLICT_ERROR');
    this.name = 'ConflictError';
  }
}

/**
 * 速率限制错误类
 */
class RateLimitError extends BusinessError {
  constructor(message = '请求过于频繁，请稍后再试') {
    super(message, 429, 'RATE_LIMIT_ERROR');
    this.name = 'RateLimitError';
  }
}

/**
 * 处理Mongoose验证错误
 */
function handleMongooseValidationError(error) {
  const errors = Object.values(error.errors).map(err => ({
    field: err.path,
    message: err.message,
    value: err.value
  }));

  return new ValidationError('数据验证失败', errors);
}

/**
 * 处理Mongoose重复键错误
 */
function handleMongooseDuplicateKeyError(error) {
  const field = Object.keys(error.keyValue)[0];
  const value = error.keyValue[field];
  
  return new ConflictError(`${field} "${value}" 已存在`);
}

/**
 * 处理Mongoose转换错误
 */
function handleMongooseCastError(error) {
  return new ValidationError(`无效的${error.path}: ${error.value}`);
}

/**
 * 处理JWT错误
 */
function handleJWTError(error) {
  if (error.name === 'JsonWebTokenError') {
    return new BusinessError('无效的访问令牌', 401, 'INVALID_TOKEN');
  }
  if (error.name === 'TokenExpiredError') {
    return new BusinessError('访问令牌已过期', 401, 'TOKEN_EXPIRED');
  }
  return new BusinessError('令牌验证失败', 401, 'TOKEN_ERROR');
}

/**
 * 全局错误处理中间件
 */
function errorHandler(error, req, res, next) {
  let err = error;

  // 记录错误日志
  if (err.isOperational) {
    logger.businessError(err, {
      url: req.url,
      method: req.method,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
      userId: req.user?.id
    });
  } else {
    logger.systemError(err, {
      url: req.url,
      method: req.method,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
      userId: req.user?.id,
      stack: err.stack
    });
  }

  // 处理特定类型的错误
  if (err.name === 'ValidationError' && err.errors) {
    err = handleMongooseValidationError(err);
  } else if (err.code === 11000) {
    err = handleMongooseDuplicateKeyError(err);
  } else if (err.name === 'CastError') {
    err = handleMongooseCastError(err);
  } else if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
    err = handleJWTError(err);
  }

  // 构建错误响应
  const response = {
    success: false,
    error: {
      message: err.message || '服务器内部错误',
      code: err.code || 'INTERNAL_ERROR'
    }
  };

  // 在开发环境中包含更多错误信息
  if (process.env.NODE_ENV === 'development') {
    response.error.stack = err.stack;
    if (err.errors) {
      response.error.details = err.errors;
    }
  }

  // 在生产环境中隐藏敏感错误信息
  if (process.env.NODE_ENV === 'production' && !err.isOperational) {
    response.error.message = '服务器内部错误';
    response.error.code = 'INTERNAL_ERROR';
  }

  const statusCode = err.statusCode || 500;
  res.status(statusCode).json(response);
}

/**
 * 404错误处理中间件
 */
function notFoundHandler(req, res, next) {
  const error = new NotFoundError(`路由 ${req.originalUrl}`);
  next(error);
}

/**
 * 异步错误包装器
 */
function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

/**
 * 验证请求体中间件
 */
function validateRequest(schema) {
  return (req, res, next) => {
    const { error, value } = schema.validate(req.body, {
      abortEarly: false,
      stripUnknown: true
    });

    if (error) {
      const errors = error.details.map(detail => ({
        field: detail.path.join('.'),
        message: detail.message,
        value: detail.context?.value
      }));

      return next(new ValidationError('请求数据验证失败', errors));
    }

    req.body = value;
    next();
  };
}

/**
 * 验证查询参数中间件
 */
function validateQuery(schema) {
  return (req, res, next) => {
    const { error, value } = schema.validate(req.query, {
      abortEarly: false,
      stripUnknown: true
    });

    if (error) {
      const errors = error.details.map(detail => ({
        field: detail.path.join('.'),
        message: detail.message,
        value: detail.context?.value
      }));

      return next(new ValidationError('查询参数验证失败', errors));
    }

    req.query = value;
    next();
  };
}

/**
 * 验证路径参数中间件
 */
function validateParams(schema) {
  return (req, res, next) => {
    const { error, value } = schema.validate(req.params, {
      abortEarly: false,
      stripUnknown: true
    });

    if (error) {
      const errors = error.details.map(detail => ({
        field: detail.path.join('.'),
        message: detail.message,
        value: detail.context?.value
      }));

      return next(new ValidationError('路径参数验证失败', errors));
    }

    req.params = value;
    next();
  };
}

/**
 * 权限检查中间件
 */
function requirePermission(permission) {
  return (req, res, next) => {
    if (!req.user) {
      return next(new BusinessError('未认证', 401, 'UNAUTHENTICATED'));
    }

    if (!req.user.permissions || !req.user.permissions.includes(permission)) {
      return next(new AuthorizationError());
    }

    next();
  };
}

/**
 * 队伍成员权限检查中间件
 */
function requireTeamMember() {
  return async (req, res, next) => {
    try {
      const teamId = req.params.teamId;
      const userId = req.user.id;

      const Team = require('../models/Team');
      const team = await Team.findById(teamId);

      if (!team) {
        return next(new NotFoundError('队伍'));
      }

      if (!team.currentMembers.includes(userId)) {
        return next(new AuthorizationError('您不是该队伍成员'));
      }

      req.team = team;
      next();
    } catch (error) {
      next(error);
    }
  };
}

/**
 * 队长权限检查中间件
 */
function requireTeamCaptain() {
  return async (req, res, next) => {
    try {
      const teamId = req.params.teamId;
      const userId = req.user.id;

      const Team = require('../models/Team');
      const team = await Team.findById(teamId);

      if (!team) {
        return next(new NotFoundError('队伍'));
      }

      if (team.captainId !== userId) {
        return next(new AuthorizationError('只有队长可以执行此操作'));
      }

      req.team = team;
      next();
    } catch (error) {
      next(error);
    }
  };
}

module.exports = {
  // 错误类
  BusinessError,
  MatchingError,
  TeamError,
  ValidationError,
  AuthorizationError,
  NotFoundError,
  ConflictError,
  RateLimitError,

  // 中间件
  errorHandler,
  notFoundHandler,
  asyncHandler,
  validateRequest,
  validateQuery,
  validateParams,
  requirePermission,
  requireTeamMember,
  requireTeamCaptain
};