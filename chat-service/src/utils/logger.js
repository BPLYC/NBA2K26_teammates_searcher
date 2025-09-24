const winston = require('winston');
const path = require('path');

// 自定义日志格式
const logFormat = winston.format.combine(
  winston.format.timestamp({
    format: 'YYYY-MM-DD HH:mm:ss'
  }),
  winston.format.errors({ stack: true }),
  winston.format.json(),
  winston.format.printf(({ timestamp, level, message, ...meta }) => {
    let logMessage = `${timestamp} [${level.toUpperCase()}]: ${message}`;
    
    if (Object.keys(meta).length > 0) {
      logMessage += `\n${JSON.stringify(meta, null, 2)}`;
    }
    
    return logMessage;
  })
);

// 创建日志目录
const logDir = path.join(process.cwd(), 'logs');

// 创建Winston logger实例
const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: logFormat,
  defaultMeta: {
    service: 'chat-service',
    version: process.env.npm_package_version || '1.0.0',
    environment: process.env.NODE_ENV || 'development'
  },
  transports: [
    // 错误日志文件
    new winston.transports.File({
      filename: path.join(logDir, 'error.log'),
      level: 'error',
      maxsize: 10 * 1024 * 1024, // 10MB
      maxFiles: 5,
      format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.json()
      )
    }),

    // 警告日志文件
    new winston.transports.File({
      filename: path.join(logDir, 'warn.log'),
      level: 'warn',
      maxsize: 10 * 1024 * 1024, // 10MB
      maxFiles: 5,
      format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.json()
      )
    }),

    // 综合日志文件
    new winston.transports.File({
      filename: path.join(logDir, 'combined.log'),
      maxsize: 20 * 1024 * 1024, // 20MB
      maxFiles: 10,
      format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.json()
      )
    }),

    // 聊天相关日志文件
    new winston.transports.File({
      filename: path.join(logDir, 'chat.log'),
      level: 'info',
      maxsize: 15 * 1024 * 1024, // 15MB
      maxFiles: 7,
      format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.json(),
        winston.format((info) => {
          // 只记录聊天相关的日志
          if (info.category === 'chat' || 
              info.message.includes('消息') || 
              info.message.includes('聊天') ||
              info.message.includes('房间') ||
              info.message.includes('WebSocket')) {
            return info;
          }
          return false;
        })()
      )
    })
  ],

  // 异常处理
  exceptionHandlers: [
    new winston.transports.File({
      filename: path.join(logDir, 'exceptions.log'),
      maxsize: 10 * 1024 * 1024, // 10MB
      maxFiles: 3
    })
  ],

  // 未捕获的Promise拒绝处理
  rejectionHandlers: [
    new winston.transports.File({
      filename: path.join(logDir, 'rejections.log'),
      maxsize: 10 * 1024 * 1024, // 10MB
      maxFiles: 3
    })
  ]
});

// 开发环境下添加控制台输出
if (process.env.NODE_ENV !== 'production') {
  logger.add(new winston.transports.Console({
    format: winston.format.combine(
      winston.format.colorize(),
      winston.format.simple(),
      winston.format.printf(({ timestamp, level, message, ...meta }) => {
        let logMessage = `${timestamp} [${level}]: ${message}`;
        
        if (Object.keys(meta).length > 0) {
          logMessage += `\n${JSON.stringify(meta, null, 2)}`;
        }
        
        return logMessage;
      })
    )
  }));
}

// 扩展logger功能
const extendedLogger = Object.create(logger);

// 添加自定义方法
Object.assign(extendedLogger, {
  // 聊天相关日志
  chat: (message, meta = {}) => {
    logger.info(message, { ...meta, category: 'chat' });
  },

  // WebSocket相关日志
  socket: (message, meta = {}) => {
    logger.info(message, { ...meta, category: 'socket' });
  },

  // 用户操作日志
  userAction: (action, userId, meta = {}) => {
    logger.info(`用户操作: ${action}`, {
      ...meta,
      userId,
      category: 'user-action',
      timestamp: new Date().toISOString()
    });
  },

  // 性能监控日志
  performance: (operation, duration, meta = {}) => {
    const level = duration > 1000 ? 'warn' : 'info';
    logger[level](`性能监控: ${operation}`, {
      ...meta,
      duration: `${duration}ms`,
      category: 'performance'
    });
  },

  // 安全相关日志
  security: (event, meta = {}) => {
    logger.warn(`安全事件: ${event}`, {
      ...meta,
      category: 'security',
      timestamp: new Date().toISOString()
    });
  },

  // 数据库操作日志
  database: (operation, collection, meta = {}) => {
    logger.debug(`数据库操作: ${operation}`, {
      ...meta,
      collection,
      category: 'database'
    });
  },

  // Redis操作日志
  redis: (operation, key, meta = {}) => {
    logger.debug(`Redis操作: ${operation}`, {
      ...meta,
      key,
      category: 'redis'
    });
  },

  // API请求日志
  apiRequest: (method, path, statusCode, duration, meta = {}) => {
    const level = statusCode >= 400 ? 'warn' : 'info';
    logger[level](`API请求: ${method} ${path}`, {
      ...meta,
      method,
      path,
      statusCode,
      duration: `${duration}ms`,
      category: 'api'
    });
  },

  // 业务逻辑日志
  business: (event, meta = {}) => {
    logger.info(`业务事件: ${event}`, {
      ...meta,
      category: 'business'
    });
  },

  // 系统监控日志
  system: (metric, value, meta = {}) => {
    logger.info(`系统监控: ${metric}`, {
      ...meta,
      value,
      category: 'system'
    });
  }
});

// 创建请求日志中间件
const requestLogger = (req, res, next) => {
  const startTime = Date.now();
  
  // 记录请求开始
  extendedLogger.debug('请求开始', {
    method: req.method,
    path: req.path,
    ip: req.ip,
    userAgent: req.get('User-Agent'),
    userId: req.user?.userId,
    category: 'request'
  });

  // 监听响应结束
  res.on('finish', () => {
    const duration = Date.now() - startTime;
    extendedLogger.apiRequest(
      req.method,
      req.path,
      res.statusCode,
      duration,
      {
        ip: req.ip,
        userAgent: req.get('User-Agent'),
        userId: req.user?.userId,
        contentLength: res.get('Content-Length')
      }
    );
  });

  next();
};

// 错误日志格式化
const formatError = (error) => {
  return {
    name: error.name,
    message: error.message,
    stack: error.stack,
    code: error.code,
    statusCode: error.statusCode
  };
};

// 清理敏感信息
const sanitizeLogData = (data) => {
  const sensitiveFields = ['password', 'token', 'secret', 'key', 'authorization'];
  const sanitized = { ...data };

  const cleanObject = (obj) => {
    if (typeof obj !== 'object' || obj === null) return obj;
    
    for (const key in obj) {
      if (sensitiveFields.some(field => key.toLowerCase().includes(field))) {
        obj[key] = '[REDACTED]';
      } else if (typeof obj[key] === 'object') {
        cleanObject(obj[key]);
      }
    }
    return obj;
  };

  return cleanObject(sanitized);
};

// 将额外的函数添加到extendedLogger
extendedLogger.requestLogger = requestLogger;
extendedLogger.formatError = formatError;
extendedLogger.sanitizeLogData = sanitizeLogData;

module.exports = extendedLogger;