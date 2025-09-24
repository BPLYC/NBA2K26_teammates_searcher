const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { redis } = require('../config/redis');
const logger = require('../utils/logger');

// JWT认证中间件
const authenticateToken = async (req, res, next) => {
  try {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1]; // Bearer TOKEN

    if (!token) {
      return res.status(401).json({
        error: '访问令牌缺失',
        code: 'TOKEN_MISSING'
      });
    }

    // 验证token
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    
    // 检查token是否在黑名单中
    const isBlacklisted = await redis.exists(`blacklist:${token}`);
    if (isBlacklisted) {
      return res.status(401).json({
        error: '访问令牌已失效',
        code: 'TOKEN_BLACKLISTED'
      });
    }

    // 从数据库获取用户信息
    const user = await User.findById(decoded.userId).select('-__v');
    if (!user) {
      return res.status(401).json({
        error: '用户不存在',
        code: 'USER_NOT_FOUND'
      });
    }

    // 检查用户状态
    if (user.status !== 'active') {
      return res.status(403).json({
        error: '用户账户已被禁用',
        code: 'USER_INACTIVE'
      });
    }

    // 更新用户最后活跃时间（异步，不阻塞请求）
    user.updateLastActive().catch(err => {
      logger.error('更新用户最后活跃时间失败:', err);
    });

    // 将用户信息添加到请求对象
    req.user = user;
    req.token = token;
    
    next();
  } catch (error) {
    logger.error('JWT认证失败:', error);
    
    if (error.name === 'JsonWebTokenError') {
      return res.status(401).json({
        error: '访问令牌无效',
        code: 'TOKEN_INVALID'
      });
    }
    
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({
        error: '访问令牌已过期',
        code: 'TOKEN_EXPIRED'
      });
    }
    
    return res.status(500).json({
      error: '认证服务异常',
      code: 'AUTH_SERVICE_ERROR'
    });
  }
};

// 可选认证中间件（不强制要求登录）
const optionalAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) {
      req.user = null;
      return next();
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    
    // 检查token是否在黑名单中
    const isBlacklisted = await redis.exists(`blacklist:${token}`);
    if (isBlacklisted) {
      req.user = null;
      return next();
    }

    const user = await User.findById(decoded.userId).select('-__v');
    if (user && user.status === 'active') {
      req.user = user;
      req.token = token;
      
      // 更新最后活跃时间
      user.updateLastActive().catch(err => {
        logger.error('更新用户最后活跃时间失败:', err);
      });
    } else {
      req.user = null;
    }
    
    next();
  } catch (error) {
    // 可选认证失败时不返回错误，继续处理请求
    req.user = null;
    next();
  }
};

// 管理员权限检查中间件
const requireAdmin = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({
      error: '需要登录',
      code: 'LOGIN_REQUIRED'
    });
  }

  // 这里可以根据实际需求添加管理员判断逻辑
  // 比如检查用户角色或特定权限
  if (req.user.role !== 'admin') {
    return res.status(403).json({
      error: '需要管理员权限',
      code: 'ADMIN_REQUIRED'
    });
  }

  next();
};

// 用户状态检查中间件
const checkUserStatus = (allowedStatuses = ['active']) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        error: '需要登录',
        code: 'LOGIN_REQUIRED'
      });
    }

    if (!allowedStatuses.includes(req.user.status)) {
      return res.status(403).json({
        error: '用户状态不允许此操作',
        code: 'USER_STATUS_FORBIDDEN',
        userStatus: req.user.status
      });
    }

    next();
  };
};

// 生成JWT token
const generateTokens = (userId) => {
  const payload = { userId };
  
  const accessToken = jwt.sign(
    payload,
    process.env.JWT_SECRET,
    { 
      expiresIn: process.env.JWT_EXPIRES_IN || '2h',
      issuer: 'nba2k-teammates-searcher',
      audience: 'user'
    }
  );
  
  const refreshToken = jwt.sign(
    payload,
    process.env.JWT_SECRET,
    { 
      expiresIn: process.env.REFRESH_TOKEN_EXPIRES_IN || '7d',
      issuer: 'nba2k-teammates-searcher',
      audience: 'refresh'
    }
  );
  
  return { accessToken, refreshToken };
};

// 验证刷新token
const verifyRefreshToken = (token) => {
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET, {
      audience: 'refresh'
    });
    return decoded;
  } catch (error) {
    throw error;
  }
};

// 将token加入黑名单
const blacklistToken = async (token) => {
  try {
    // 解析token获取过期时间
    const decoded = jwt.decode(token);
    if (decoded && decoded.exp) {
      const expiresIn = decoded.exp - Math.floor(Date.now() / 1000);
      if (expiresIn > 0) {
        await redis.set(`blacklist:${token}`, '1', expiresIn);
      }
    }
  } catch (error) {
    logger.error('将token加入黑名单失败:', error);
  }
};

module.exports = {
  authenticateToken,
  optionalAuth,
  requireAdmin,
  checkUserStatus,
  generateTokens,
  verifyRefreshToken,
  blacklistToken
};