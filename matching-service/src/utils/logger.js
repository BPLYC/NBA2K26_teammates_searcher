const winston = require('winston');
const path = require('path');

// 定义日志级别
const levels = {
  error: 0,
  warn: 1,
  info: 2,
  http: 3,
  debug: 4
};

// 定义日志颜色
const colors = {
  error: 'red',
  warn: 'yellow',
  info: 'green',
  http: 'magenta',
  debug: 'white'
};

// 添加颜色到winston
winston.addColors(colors);

// 自定义日志格式
const format = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss:ms' }),
  winston.format.colorize({ all: true }),
  winston.format.printf((info) => {
    const { timestamp, level, message, ...meta } = info;
    const metaStr = Object.keys(meta).length ? JSON.stringify(meta, null, 2) : '';
    return `${timestamp} [${level}]: ${message} ${metaStr}`;
  })
);

// 文件日志格式（不包含颜色）
const fileFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss:ms' }),
  winston.format.errors({ stack: true }),
  winston.format.json()
);

// 创建传输器
const transports = [
  // 控制台输出
  new winston.transports.Console({
    format: format,
    level: process.env.LOG_LEVEL || 'info'
  }),

  // 错误日志文件
  new winston.transports.File({
    filename: path.join(process.cwd(), 'logs', 'error.log'),
    level: 'error',
    format: fileFormat,
    maxsize: 5242880, // 5MB
    maxFiles: 5
  }),

  // 组合日志文件
  new winston.transports.File({
    filename: path.join(process.cwd(), 'logs', 'combined.log'),
    format: fileFormat,
    maxsize: 5242880, // 5MB
    maxFiles: 5
  })
];

// 在生产环境中添加更多传输器
if (process.env.NODE_ENV === 'production') {
  // 可以添加其他传输器，如发送到日志服务
}

// 创建logger实例
const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  levels,
  format: fileFormat,
  transports,
  exitOnError: false
});

// 创建流对象用于HTTP请求日志
logger.stream = {
  write: (message) => {
    logger.http(message.trim());
  }
};

// 扩展logger功能
class Logger {
  constructor(winstonLogger) {
    this.winston = winstonLogger;
  }

  // 基础日志方法
  error(message, meta = {}) {
    this.winston.error(message, meta);
  }

  warn(message, meta = {}) {
    this.winston.warn(message, meta);
  }

  info(message, meta = {}) {
    this.winston.info(message, meta);
  }

  http(message, meta = {}) {
    this.winston.http(message, meta);
  }

  debug(message, meta = {}) {
    this.winston.debug(message, meta);
  }

  // 专用日志方法
  
  /**
   * 记录匹配相关日志
   */
  matching(message, meta = {}) {
    this.winston.info(`[MATCHING] ${message}`, {
      ...meta,
      category: 'matching'
    });
  }

  /**
   * 记录队伍相关日志
   */
  team(message, meta = {}) {
    this.winston.info(`[TEAM] ${message}`, {
      ...meta,
      category: 'team'
    });
  }

  /**
   * 记录用户操作日志
   */
  userAction(action, userId, meta = {}) {
    this.winston.info(`[USER_ACTION] ${action}`, {
      userId,
      action,
      ...meta,
      category: 'user_action'
    });
  }

  /**
   * 记录API请求日志
   */
  apiRequest(method, url, statusCode, responseTime, meta = {}) {
    const level = statusCode >= 400 ? 'error' : 'http';
    this.winston[level](`[API] ${method} ${url} ${statusCode}`, {
      method,
      url,
      statusCode,
      responseTime,
      ...meta,
      category: 'api'
    });
  }

  /**
   * 记录数据库操作日志
   */
  database(operation, collection, meta = {}) {
    this.winston.debug(`[DATABASE] ${operation} on ${collection}`, {
      operation,
      collection,
      ...meta,
      category: 'database'
    });
  }

  /**
   * 记录Redis操作日志
   */
  redis(operation, key, meta = {}) {
    this.winston.debug(`[REDIS] ${operation} ${key}`, {
      operation,
      key,
      ...meta,
      category: 'redis'
    });
  }

  /**
   * 记录性能日志
   */
  performance(operation, duration, meta = {}) {
    const level = duration > 1000 ? 'warn' : 'debug';
    this.winston[level](`[PERFORMANCE] ${operation} took ${duration}ms`, {
      operation,
      duration,
      ...meta,
      category: 'performance'
    });
  }

  /**
   * 记录安全相关日志
   */
  security(event, meta = {}) {
    this.winston.warn(`[SECURITY] ${event}`, {
      event,
      ...meta,
      category: 'security'
    });
  }

  /**
   * 记录业务逻辑错误
   */
  businessError(error, context = {}) {
    this.winston.error(`[BUSINESS_ERROR] ${error.message}`, {
      error: error.message,
      stack: error.stack,
      ...context,
      category: 'business_error'
    });
  }

  /**
   * 记录系统错误
   */
  systemError(error, context = {}) {
    this.winston.error(`[SYSTEM_ERROR] ${error.message}`, {
      error: error.message,
      stack: error.stack,
      ...context,
      category: 'system_error'
    });
  }

  /**
   * 记录WebSocket相关日志
   */
  websocket(event, socketId, meta = {}) {
    this.winston.info(`[WEBSOCKET] ${event}`, {
      event,
      socketId,
      ...meta,
      category: 'websocket'
    });
  }

  /**
   * 记录缓存操作日志
   */
  cache(operation, key, hit = null, meta = {}) {
    this.winston.debug(`[CACHE] ${operation} ${key}${hit !== null ? ` (${hit ? 'HIT' : 'MISS'})` : ''}`, {
      operation,
      key,
      hit,
      ...meta,
      category: 'cache'
    });
  }

  /**
   * 记录外部API调用日志
   */
  externalApi(service, method, url, statusCode, responseTime, meta = {}) {
    const level = statusCode >= 400 ? 'error' : 'info';
    this.winston[level](`[EXTERNAL_API] ${service} ${method} ${url} ${statusCode}`, {
      service,
      method,
      url,
      statusCode,
      responseTime,
      ...meta,
      category: 'external_api'
    });
  }

  // 获取winston实例（用于流等特殊用途）
  getWinstonInstance() {
    return this.winston;
  }

  // 获取流对象
  get stream() {
    return this.winston.stream;
  }
}

// 创建并导出logger实例
const loggerInstance = new Logger(logger);

// 处理未捕获的异常和Promise拒绝
process.on('uncaughtException', (error) => {
  loggerInstance.systemError(error, { type: 'uncaughtException' });
  process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
  loggerInstance.systemError(new Error(reason), { 
    type: 'unhandledRejection',
    promise: promise.toString()
  });
});

module.exports = loggerInstance;