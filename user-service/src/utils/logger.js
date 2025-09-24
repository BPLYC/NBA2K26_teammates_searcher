const winston = require('winston');
const path = require('path');

// 日志级别
const levels = {
  error: 0,
  warn: 1,
  info: 2,
  http: 3,
  debug: 4,
};

// 日志颜色
const colors = {
  error: 'red',
  warn: 'yellow',
  info: 'green',
  http: 'magenta',
  debug: 'white',
};

winston.addColors(colors);

// 日志格式
const format = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss:ms' }),
  winston.format.colorize({ all: true }),
  winston.format.printf(
    (info) => `${info.timestamp} ${info.level}: ${info.message}`,
  ),
);

// 文件日志格式（不包含颜色）
const fileFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss:ms' }),
  winston.format.errors({ stack: true }),
  winston.format.json(),
);

// 传输器配置
const transports = [
  // 控制台输出
  new winston.transports.Console({
    format,
    level: process.env.LOG_LEVEL || 'info',
  }),
];

// 生产环境添加文件日志
if (process.env.NODE_ENV === 'production') {
  const logDir = process.env.LOG_FILE_PATH || './logs';
  
  // 确保日志目录存在
  const fs = require('fs');
  if (!fs.existsSync(logDir)) {
    fs.mkdirSync(logDir, { recursive: true });
  }
  
  // 错误日志文件
  transports.push(
    new winston.transports.File({
      filename: path.join(logDir, 'error.log'),
      level: 'error',
      format: fileFormat,
      maxsize: 5242880, // 5MB
      maxFiles: 5,
    })
  );
  
  // 综合日志文件
  transports.push(
    new winston.transports.File({
      filename: path.join(logDir, 'combined.log'),
      format: fileFormat,
      maxsize: 5242880, // 5MB
      maxFiles: 5,
    })
  );
}

// 创建logger实例
const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  levels,
  format: fileFormat,
  transports,
  exitOnError: false,
});

// 处理未捕获的异常
logger.exceptions.handle(
  new winston.transports.Console({
    format: winston.format.combine(
      winston.format.colorize(),
      winston.format.simple()
    )
  })
);

// 处理未处理的Promise拒绝
process.on('unhandledRejection', (reason, promise) => {
  logger.error('Unhandled Rejection at:', promise, 'reason:', reason);
});

// 添加请求日志方法
logger.logRequest = (req, res, responseTime) => {
  const message = `${req.method} ${req.originalUrl} ${res.statusCode} - ${responseTime}ms - ${req.ip}`;
  
  if (res.statusCode >= 400) {
    logger.error(message);
  } else {
    logger.http(message);
  }
};

// 添加错误日志方法
logger.logError = (error, req = null) => {
  let message = `Error: ${error.message}`;
  
  if (req) {
    message += ` | Request: ${req.method} ${req.originalUrl}`;
    if (req.user) {
      message += ` | User: ${req.user.id}`;
    }
  }
  
  if (error.stack) {
    message += ` | Stack: ${error.stack}`;
  }
  
  logger.error(message);
};

// 添加用户操作日志方法
logger.logUserAction = (userId, action, details = {}) => {
  logger.info(`User Action | UserID: ${userId} | Action: ${action} | Details: ${JSON.stringify(details)}`);
};

// 添加性能日志方法
logger.logPerformance = (operation, duration, details = {}) => {
  const message = `Performance | Operation: ${operation} | Duration: ${duration}ms`;
  
  if (details && Object.keys(details).length > 0) {
    logger.info(`${message} | Details: ${JSON.stringify(details)}`);
  } else {
    logger.info(message);
  }
  
  // 如果操作时间过长，记录警告
  if (duration > 1000) {
    logger.warn(`Slow Operation Detected | ${message}`);
  }
};

module.exports = logger;