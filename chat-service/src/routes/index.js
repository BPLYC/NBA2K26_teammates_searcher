const express = require('express');
const chatRoutes = require('./chat');
const errorHandler = require('../middleware/errorHandler');

const router = express.Router();

// 健康检查
router.get('/health', (req, res) => {
  const socketService = req.app.get('socketService');
  const connections = socketService && socketService.getConnectionStats ? 
    socketService.getConnectionStats().connectedUsers : 0;
    
  res.json({
    success: true,
    message: '聊天服务运行正常',
    timestamp: new Date().toISOString(),
    service: 'chat-service',
    version: process.env.npm_package_version || '1.0.0',
    uptime: process.uptime(),
    memory: process.memoryUsage(),
    connections: connections
  });
});

// API版本信息
router.get('/version', (req, res) => {
  res.json({
    success: true,
    data: {
      service: 'chat-service',
      version: process.env.npm_package_version || '1.0.0',
      apiVersion: 'v1',
      nodeVersion: process.version,
      environment: process.env.NODE_ENV || 'development',
      buildTime: process.env.BUILD_TIME || new Date().toISOString()
    }
  });
});

// 服务状态检查
router.get('/status', async (req, res) => {
  try {
    const status = {
      service: 'chat-service',
      status: 'healthy',
      timestamp: new Date().toISOString(),
      checks: {
        database: 'unknown',
        redis: 'unknown',
        websocket: 'unknown'
      }
    };

    // 检查数据库连接
    try {
      const mongoose = require('mongoose');
      if (mongoose.connection.readyState === 1) {
        status.checks.database = 'healthy';
      } else {
        status.checks.database = 'unhealthy';
        status.status = 'degraded';
      }
    } catch (error) {
      status.checks.database = 'error';
      status.status = 'unhealthy';
    }

    // 检查Redis连接
    try {
      const redisClient = req.app.get('redisClient');
      if (redisClient && redisClient.isReady) {
        await redisClient.ping();
        status.checks.redis = 'healthy';
      } else {
        status.checks.redis = 'unhealthy';
        status.status = 'degraded';
      }
    } catch (error) {
      status.checks.redis = 'error';
      status.status = 'unhealthy';
    }

    // 检查WebSocket服务
    try {
      const socketService = req.app.get('socketService');
      if (socketService && socketService.isRunning()) {
        status.checks.websocket = 'healthy';
      } else {
        status.checks.websocket = 'unhealthy';
        status.status = 'degraded';
      }
    } catch (error) {
      status.checks.websocket = 'error';
      status.status = 'unhealthy';
    }

    res.json({
      success: true,
      data: status
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: '状态检查失败',
      error: error.message
    });
  }
});

// 挂载聊天路由
router.use('/api/v1/chat', chatRoutes);

// API根路径
router.get('/api/v1', (req, res) => {
  res.json({
    success: true,
    message: '欢迎使用NBA 2K队友匹配聊天服务API',
    version: 'v1',
    endpoints: {
      health: '/health',
      status: '/status',
      version: '/version',
      chat: '/api/v1/chat',
      websocket: '/socket.io'
    },
    documentation: process.env.API_DOCS_URL || 'https://docs.example.com/chat-api'
  });
});

// 根路径重定向
router.get('/', (req, res) => {
  res.redirect('/api/v1');
});

// 404处理
router.use('*', (req, res) => {
  res.status(404).json({
    success: false,
    message: '请求的资源不存在',
    path: req.originalUrl,
    method: req.method,
    timestamp: new Date().toISOString()
  });
});

// 错误处理
router.use(errorHandler.handle);

module.exports = router;