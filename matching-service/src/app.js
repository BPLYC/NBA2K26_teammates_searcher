const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const mongoSanitize = require('express-mongo-sanitize');
const xss = require('xss-clean');
const hpp = require('hpp');

const routes = require('./routes');
const { 
  errorHandler, 
  notFoundHandler,
  asyncHandler 
} = require('./middleware/errorHandler');
const logger = require('./utils/logger');
const databaseConfig = require('./config/database');
const redisClient = require('./config/redis');
const swaggerSetup = require('./config/swagger');

// 创建Express应用
const app = express();

// 信任代理（用于部署在反向代理后面）
app.set('trust proxy', 1);

// 安全中间件
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      scriptSrc: ["'self'"],
      imgSrc: ["'self'", "data:", "https:"],
    },
  },
  crossOriginEmbedderPolicy: false
}));

// CORS配置
const corsOptions = {
  origin: function (origin, callback) {
    // 允许的域名列表
    const allowedOrigins = [
      'http://localhost:3000',
      'http://localhost:3001',
      'https://your-domain.com'
    ];
    
    // 开发环境允许所有来源
    if (process.env.NODE_ENV === 'development') {
      return callback(null, true);
    }
    
    // 生产环境检查白名单
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error('不允许的CORS来源'));
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  maxAge: 86400 // 24小时
};

app.use(cors(corsOptions));

// 压缩响应
app.use(compression({
  filter: (req, res) => {
    if (req.headers['x-no-compression']) {
      return false;
    }
    return compression.filter(req, res);
  },
  threshold: 1024 // 只压缩大于1KB的响应
}));

// 请求日志
const morganFormat = process.env.NODE_ENV === 'production' ? 'combined' : 'dev';
app.use(morgan(morganFormat, {
  stream: {
    write: (message) => logger.info(message.trim())
  },
  skip: (req, res) => {
    // 跳过健康检查请求的日志
    return req.url === '/api/health' && res.statusCode < 400;
  }
}));

// 全局速率限制
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15分钟
  max: process.env.NODE_ENV === 'production' ? 1000 : 10000, // 生产环境更严格
  message: {
    success: false,
    error: {
      message: '请求过于频繁，请稍后再试',
      code: 'RATE_LIMIT_EXCEEDED'
    }
  },
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    logger.warn(`Rate limit exceeded for IP: ${req.ip}, URL: ${req.url}`);
    res.status(429).json({
      success: false,
      error: {
        message: '请求过于频繁，请稍后再试',
        code: 'RATE_LIMIT_EXCEEDED'
      }
    });
  }
});

app.use(globalLimiter);

// 解析请求体
app.use(express.json({ 
  limit: '10mb',
  verify: (req, res, buf) => {
    try {
      JSON.parse(buf);
    } catch (e) {
      res.status(400).json({
        success: false,
        error: {
          message: '无效的JSON格式',
          code: 'INVALID_JSON'
        }
      });
      throw new Error('Invalid JSON');
    }
  }
}));

app.use(express.urlencoded({ 
  extended: true, 
  limit: '10mb' 
}));

// 安全清理
app.use(mongoSanitize()); // 防止NoSQL注入
app.use(xss()); // 防止XSS攻击
app.use(hpp()); // 防止HTTP参数污染

// 请求ID中间件（用于日志追踪）
app.use((req, res, next) => {
  req.requestId = require('crypto').randomUUID();
  res.setHeader('X-Request-ID', req.requestId);
  next();
});

// 请求开始时间（用于性能监控）
app.use((req, res, next) => {
  req.startTime = Date.now();
  next();
});

// 用户认证中间件 - 排除公共接口
app.use(asyncHandler(async (req, res, next) => {
  // 不需要认证的路径
  const publicPaths = [
    '/health',
    '/version', 
    '/status',
    '/',
    '/api-docs',
    '/swagger'
  ];
  
  // 检查是否为公共路径
  const isPublicPath = publicPaths.some(path => 
    req.path === path || req.path.startsWith(path)
  );
  
  if (isPublicPath) {
    return next();
  }
  
  const token = req.headers.authorization?.replace('Bearer ', '');
  
  if (!token) {
    return res.status(401).json({
      success: false,
      error: {
        message: '未提供认证令牌',
        code: 'NO_TOKEN'
      }
    });
  }

  try {
    // 这里应该调用用户服务验证token
    // 暂时模拟用户信息
    req.user = {
      id: '507f1f77bcf86cd799439011', // 模拟用户ID
      username: 'testuser',
      skillLevel: 75,
      preferredPositions: ['PG', 'SG'],
      region: '北京',
      isActive: true
    };
    
    next();
  } catch (error) {
    logger.error('Token验证失败:', error);
    return res.status(401).json({
      success: false,
      error: {
        message: '无效的认证令牌',
        code: 'INVALID_TOKEN'
      }
    });
  }
}));

// 响应时间记录
app.use((req, res, next) => {
  res.on('finish', () => {
    const duration = Date.now() - req.startTime;
    logger.info(`${req.method} ${req.url} - ${res.statusCode} - ${duration}ms`);
    
    // 记录慢请求
    if (duration > 1000) {
      logger.warn(`Slow request: ${req.method} ${req.url} - ${duration}ms`);
    }
  });
  next();
});

// 设置Swagger文档
swaggerSetup(app);

// 挂载路由
app.use('/api', routes);

// 根路径重定向
app.get('/', (req, res) => {
  res.json({
    success: true,
    message: 'NBA2K26 组队匹配服务',
    service: 'matching-service',
    version: process.env.SERVICE_VERSION || '1.0.0',
    timestamp: new Date().toISOString(),
    endpoints: {
      health: '/api/health',
      version: '/api/version',
      status: '/api/status',
      teams: '/api/teams',
      matching: '/api/matching'
    }
  });
});

// 404错误处理
app.use(notFoundHandler);

// 全局错误处理
app.use(errorHandler);

// 数据库连接初始化
const initializeDatabase = async () => {
  try {
    await databaseConfig.connect();
    logger.info('数据库连接成功');
  } catch (error) {
    logger.error('数据库连接失败:', error);
    process.exit(1);
  }
};

// Redis连接初始化
const initializeRedis = async () => {
  try {
    await redisClient.connect();
    logger.info('Redis连接成功');
  } catch (error) {
    logger.error('Redis连接失败:', error);
    process.exit(1);
  }
};

// 应用初始化
const initializeApp = async () => {
  await initializeDatabase();
  await initializeRedis();
  
  // 启动自动匹配定时器
  const matchingService = require('./services/matchingService');
  matchingService.startAutoMatching();
  
  logger.info('匹配服务初始化完成');
};

// 优雅关闭处理
const gracefulShutdown = async (signal) => {
  logger.info(`收到${signal}信号，开始优雅关闭...`);
  
  try {
    // 停止接收新请求
    server.close(() => {
      logger.info('HTTP服务器已关闭');
    });
    
    // 关闭数据库连接
    await databaseConfig.disconnect();
    logger.info('数据库连接已关闭');
    
    // 关闭Redis连接
    await redisClient.disconnect();
    logger.info('Redis连接已关闭');
    
    logger.info('优雅关闭完成');
    process.exit(0);
  } catch (error) {
    logger.error('优雅关闭过程中发生错误:', error);
    process.exit(1);
  }
};

// 监听关闭信号
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

// 未捕获异常处理
process.on('uncaughtException', (error) => {
  logger.error('未捕获的异常:', error);
  process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
  logger.error('未处理的Promise拒绝:', reason);
  process.exit(1);
});

module.exports = { app, initializeApp };