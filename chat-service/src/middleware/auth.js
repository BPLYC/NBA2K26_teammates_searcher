const jwt = require('jsonwebtoken');
const logger = require('../utils/logger');

/**
 * JWT认证中间件
 */
const authMiddleware = async (req, res, next) => {
  try {
    // 从请求头获取token
    const authHeader = req.headers.authorization;
    
    if (!authHeader) {
      return res.status(401).json({
        success: false,
        message: '缺少认证令牌',
        code: 'MISSING_TOKEN'
      });
    }

    // 检查Bearer格式
    const parts = authHeader.split(' ');
    if (parts.length !== 2 || parts[0] !== 'Bearer') {
      return res.status(401).json({
        success: false,
        message: '认证令牌格式错误',
        code: 'INVALID_TOKEN_FORMAT'
      });
    }

    const token = parts[1];

    // 验证JWT token
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    
    // 检查token是否过期
    if (decoded.exp && Date.now() >= decoded.exp * 1000) {
      return res.status(401).json({
        success: false,
        message: '认证令牌已过期',
        code: 'TOKEN_EXPIRED'
      });
    }

    // 检查必要的用户信息
    if (!decoded.userId) {
      return res.status(401).json({
        success: false,
        message: '认证令牌信息不完整',
        code: 'INVALID_TOKEN_PAYLOAD'
      });
    }

    // 将用户信息添加到请求对象
    req.user = {
      userId: decoded.userId,
      openId: decoded.openId || '',
      nickname: decoded.nickname || '',
      avatar: decoded.avatar || '',
      role: decoded.role || 'user',
      permissions: decoded.permissions || [],
      sessionId: decoded.sessionId || '',
      iat: decoded.iat,
      exp: decoded.exp
    };

    // 记录用户访问日志
    logger.info('用户认证成功', {
      userId: req.user.userId,
      openId: req.user.openId,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
      path: req.path,
      method: req.method
    });

    next();
  } catch (error) {
    logger.error('认证失败', {
      error: error.message,
      stack: error.stack,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
      path: req.path,
      method: req.method
    });

    // 根据错误类型返回不同的响应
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

    if (error.name === 'NotBeforeError') {
      return res.status(401).json({
        success: false,
        message: '认证令牌尚未生效',
        code: 'TOKEN_NOT_ACTIVE'
      });
    }

    return res.status(500).json({
      success: false,
      message: '认证服务异常',
      code: 'AUTH_SERVICE_ERROR'
    });
  }
};

/**
 * WebSocket认证中间件
 */
const socketAuthMiddleware = (socket, next) => {
  try {
    // 从握手数据获取token
    const token = socket.handshake.auth.token || socket.handshake.query.token;
    
    if (!token) {
      return next(new Error('缺少认证令牌'));
    }

    // 验证JWT token
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    
    // 检查token是否过期
    if (decoded.exp && Date.now() >= decoded.exp * 1000) {
      return next(new Error('认证令牌已过期'));
    }

    // 检查必要的用户信息
    if (!decoded.userId || !decoded.openId) {
      return next(new Error('认证令牌信息不完整'));
    }

    // 将用户信息添加到socket对象
    socket.user = {
      userId: decoded.userId,
      openId: decoded.openId,
      nickname: decoded.nickname || '',
      avatar: decoded.avatar || '',
      role: decoded.role || 'user',
      permissions: decoded.permissions || [],
      sessionId: decoded.sessionId || '',
      iat: decoded.iat,
      exp: decoded.exp
    };

    // 记录WebSocket连接日志
    logger.info('WebSocket用户认证成功', {
      userId: socket.user.userId,
      openId: socket.user.openId,
      socketId: socket.id,
      ip: socket.handshake.address,
      userAgent: socket.handshake.headers['user-agent']
    });

    next();
  } catch (error) {
    logger.error('WebSocket认证失败', {
      error: error.message,
      stack: error.stack,
      socketId: socket.id,
      ip: socket.handshake.address,
      userAgent: socket.handshake.headers['user-agent']
    });

    // 根据错误类型返回不同的错误信息
    if (error.name === 'JsonWebTokenError') {
      return next(new Error('认证令牌无效'));
    }

    if (error.name === 'TokenExpiredError') {
      return next(new Error('认证令牌已过期'));
    }

    if (error.name === 'NotBeforeError') {
      return next(new Error('认证令牌尚未生效'));
    }

    return next(new Error('认证服务异常'));
  }
};

/**
 * 权限检查中间件
 */
const requirePermission = (permission) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: '用户未认证',
        code: 'USER_NOT_AUTHENTICATED'
      });
    }

    // 检查用户是否有所需权限
    if (!req.user.permissions.includes(permission) && req.user.role !== 'admin') {
      logger.warn('用户权限不足', {
        userId: req.user.userId,
        requiredPermission: permission,
        userPermissions: req.user.permissions,
        userRole: req.user.role,
        path: req.path,
        method: req.method
      });

      return res.status(403).json({
        success: false,
        message: '权限不足',
        code: 'INSUFFICIENT_PERMISSIONS',
        requiredPermission: permission
      });
    }

    next();
  };
};

/**
 * 角色检查中间件
 */
const requireRole = (roles) => {
  const roleArray = Array.isArray(roles) ? roles : [roles];
  
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: '用户未认证',
        code: 'USER_NOT_AUTHENTICATED'
      });
    }

    // 检查用户是否有所需角色
    if (!roleArray.includes(req.user.role)) {
      logger.warn('用户角色不足', {
        userId: req.user.userId,
        requiredRoles: roleArray,
        userRole: req.user.role,
        path: req.path,
        method: req.method
      });

      return res.status(403).json({
        success: false,
        message: '角色权限不足',
        code: 'INSUFFICIENT_ROLE',
        requiredRoles: roleArray
      });
    }

    next();
  };
};

/**
 * 可选认证中间件（不强制要求认证）
 */
const optionalAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    
    if (!authHeader) {
      return next();
    }

    const parts = authHeader.split(' ');
    if (parts.length !== 2 || parts[0] !== 'Bearer') {
      return next();
    }

    const token = parts[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    
    // 检查token是否过期
    if (decoded.exp && Date.now() >= decoded.exp * 1000) {
      return next();
    }

    // 检查必要的用户信息
    if (!decoded.userId || !decoded.openId) {
      return next();
    }

    // 将用户信息添加到请求对象
    req.user = {
      userId: decoded.userId,
      openId: decoded.openId,
      nickname: decoded.nickname || '',
      avatar: decoded.avatar || '',
      role: decoded.role || 'user',
      permissions: decoded.permissions || [],
      sessionId: decoded.sessionId || '',
      iat: decoded.iat,
      exp: decoded.exp
    };

    next();
  } catch (error) {
    // 可选认证失败时不返回错误，继续执行
    next();
  }
};

module.exports = {
  authMiddleware,
  socketAuthMiddleware,
  requirePermission,
  requireRole,
  optionalAuth
};