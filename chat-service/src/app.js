const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const rateLimit = require('express-rate-limit');
const mongoSanitize = require('express-mongo-sanitize');
const xss = require('xss-clean');
const hpp = require('hpp');
const { v4: uuidv4 } = require('uuid');

// 导入配置和服务
const logger = require('./utils/logger');
const { connectDatabase, setupDatabaseEventListeners } = require('./config/database');
const { connectRedis, setupRedisEventListeners, RedisCache } = require('./config/redis');
const routes = require('./routes');
const socketService = require('./services/socketService');
const { socketAuthMiddleware } = require('./middleware/auth');
const errorHandler = require('./middleware/errorHandler');
const swaggerSetup = require('./config/swagger');

// 创建Express应用
const app = express();
const server = http.createServer(app);

// 创建Socket.IO实例
const io = socketIo(server, {
  cors: {
    origin: process.env.CORS_ORIGIN || "*",
    methods: ["GET", "POST"],
    credentials: true
  },
  transports: ['websocket', 'polling'],
  pingTimeout: 60000,
  pingInterval: 25000,
  upgradeTimeout: 30000,
  maxHttpBufferSize: 1e6, // 1MB
  allowEIO3: true
});

// 信任代理
app.set('trust proxy', 1);

// 安全中间件
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      scriptSrc: ["'self'"],
      imgSrc: ["'self'", "data:", "https:"],
      connectSrc: ["'self'", "ws:", "wss:"],
      fontSrc: ["'self'"],
      objectSrc: ["'none'"],
      mediaSrc: ["'self'"],
      frameSrc: ["'none'"]
    }
  },
  crossOriginEmbedderPolicy: false
}));

// CORS配置
app.use(cors({
  origin: (origin, callback) => {
    const allowedOrigins = (process.env.CORS_ORIGIN || '*').split(',');
    
    if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error('CORS策略不允许此来源'));
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'X-Request-ID'],
  exposedHeaders: ['X-Request-ID', 'X-Response-Time']
}));

// 压缩中间件
app.use(compression({
  filter: (req, res) => {
    if (req.headers['x-no-compression']) {
      return false;
    }
    return compression.filter(req, res);
  },
  threshold: 1024
}));

// 速率限制
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15分钟
  max: process.env.RATE_LIMIT_MAX || 1000, // 限制每个IP 15分钟内最多1000个请求
  message: {
    success: false,
    message: '请求过于频繁，请稍后再试',
    code: 'RATE_LIMIT_EXCEEDED'
  },
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => {
    // 跳过健康检查和内部请求
    return req.path === '/health' || req.path === '/status';
  }
});

app.use(limiter);

// 请求解析中间件
app.use(express.json({ 
  limit: process.env.JSON_LIMIT || '10mb',
  verify: (req, res, buf) => {
    req.rawBody = buf;
  }
}));

app.use(express.urlencoded({ 
  extended: true, 
  limit: process.env.URL_ENCODED_LIMIT || '10mb' 
}));

// 安全清理中间件
app.use(mongoSanitize()); // 防止NoSQL注入
app.use(xss()); // 防止XSS攻击
app.use(hpp()); // 防止HTTP参数污染

// 请求ID中间件
app.use((req, res, next) => {
  req.id = req.headers['x-request-id'] || uuidv4();
  res.setHeader('X-Request-ID', req.id);
  next();
});

// 请求开始时间中间件
app.use((req, res, next) => {
  req.startTime = Date.now();
  next();
});

// 请求日志中间件
app.use(logger.requestLogger);

// 响应时间中间件
app.use((req, res, next) => {
  req.startTime = Date.now();
  
  const originalSend = res.send;
  res.send = function(data) {
    const responseTime = Date.now() - req.startTime;
    res.setHeader('X-Response-Time', `${responseTime}ms`);
    
    // 记录慢请求
    if (responseTime > 1000) {
      logger.performance('慢请求', responseTime, {
        method: req.method,
        path: req.path,
        statusCode: res.statusCode,
        userId: req.user?.userId
      });
    }
    
    return originalSend.call(this, data);
  };
  
  next();
});

// 应用初始化函数
const initializeApp = async () => {
  try {
    logger.info('正在初始化聊天服务应用...', {
      environment: process.env.NODE_ENV || 'development',
      version: process.env.npm_package_version || '1.0.0'
    });

    // 连接数据库
    await connectDatabase();
    setupDatabaseEventListeners();

    // 连接Redis
    let redisClient, redisPublisher, redisSubscriber, redisCache;
    try {
      const redisConnections = await connectRedis();
      redisClient = redisConnections.redisClient;
      redisPublisher = redisConnections.redisPublisher;
      redisSubscriber = redisConnections.redisSubscriber;
      setupRedisEventListeners();
      
      // 创建Redis缓存实例
      redisCache = new RedisCache(redisClient);
      
      logger.info('Redis连接成功');
    } catch (error) {
      logger.warn('Redis连接失败，使用内存存储作为fallback', {
        error: error.message
      });
      // 使用内存存储作为fallback
      redisClient = null;
      redisPublisher = null;
      redisSubscriber = null;
      redisCache = null;
    }

    // 将服务实例添加到app
    app.set('redisClient', redisClient);
    app.set('redisPublisher', redisPublisher);
    app.set('redisSubscriber', redisSubscriber);
    app.set('redisCache', redisCache);

    // 初始化Socket服务
    const socketServiceInstance = socketService.initialize(io, {
      redisClient,
      redisPublisher,
      redisSubscriber
    });
    
    app.set('socketService', socketServiceInstance);

    // Socket.IO认证中间件
    io.use(socketAuthMiddleware);

    // Socket.IO连接处理
    io.on('connection', (socket) => {
      socketServiceInstance.handleConnection(socket);
    });

    // 设置Swagger文档
    swaggerSetup(app);

    // 挂载路由
    app.use('/', routes);

    // 404处理
    app.use(errorHandler.notFound);

    // 全局错误处理
    app.use(errorHandler.handle);

    logger.info('聊天服务应用初始化完成', {
      environment: process.env.NODE_ENV || 'development',
      version: process.env.npm_package_version || '1.0.0'
    });

    return app;
  } catch (error) {
    logger.error('应用初始化失败', {
      error: error.message,
      stack: error.stack
    });
    throw error;
  }
};

// 优雅关闭处理
const gracefulShutdown = async (signal) => {
  logger.info(`收到${signal}信号，开始优雅关闭...`);

  try {
    // 停止接受新连接
    server.close(async () => {
      logger.info('HTTP服务器已关闭');

      try {
        // 关闭Socket.IO连接
        if (io) {
          io.close();
          logger.info('Socket.IO服务器已关闭');
        }

        // 关闭数据库连接
        const { closeDatabaseConnection } = require('./config/database');
        await closeDatabaseConnection();

        // 关闭Redis连接
        const { closeRedisConnection } = require('./config/redis');
        await closeRedisConnection();

        logger.info('优雅关闭完成');
        process.exit(0);
      } catch (error) {
        logger.error('优雅关闭过程中发生错误', {
          error: error.message,
          stack: error.stack
        });
        process.exit(1);
      }
    });

    // 设置强制退出超时
    setTimeout(() => {
      logger.error('优雅关闭超时，强制退出');
      process.exit(1);
    }, 30000);
  } catch (error) {
    logger.error('优雅关闭失败', {
      error: error.message,
      stack: error.stack
    });
    process.exit(1);
  }
};

// 监听进程信号
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

// 未捕获异常处理
process.on('uncaughtException', (error) => {
  console.error('未捕获的异常:', error.message);
  console.error('堆栈:', error.stack);
  
  // 优雅关闭
  gracefulShutdown('uncaughtException');
});

// 未处理的Promise拒绝处理
process.on('unhandledRejection', (reason, promise) => {
  console.error('未处理的Promise拒绝:', reason);
  console.error('Promise:', promise);
  
  // 优雅关闭
  gracefulShutdown('unhandledRejection');
});

// 内存使用监控 - 暂时禁用以避免服务退出
// setInterval(() => {
//   const memUsage = process.memoryUsage();
//   const memUsageMB = {
//     rss: Math.round(memUsage.rss / 1024 / 1024),
//     heapTotal: Math.round(memUsage.heapTotal / 1024 / 1024),
//     heapUsed: Math.round(memUsage.heapUsed / 1024 / 1024),
//     external: Math.round(memUsage.external / 1024 / 1024)
//   };

//   logger.system('内存使用情况', memUsageMB);

//   // 内存使用过高警告
//   if (memUsageMB.heapUsed > 500) {
//     logger.warn('内存使用过高', memUsageMB);
//   }
// }, 60000); // 每分钟检查一次

module.exports = {
  app,
  server,
  io,
  initializeApp
};