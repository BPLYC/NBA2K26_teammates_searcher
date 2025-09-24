const express = require('express');
const teamsRouter = require('./teams');
const matchingRouter = require('./matching');

const router = express.Router();

// 健康检查路由
router.get('/health', (req, res) => {
  res.json({
    success: true,
    message: 'Matching Service is running',
    timestamp: new Date().toISOString(),
    service: 'matching-service',
    version: process.env.SERVICE_VERSION || '1.0.0'
  });
});

// API版本信息
router.get('/version', (req, res) => {
  res.json({
    success: true,
    data: {
      service: 'matching-service',
      version: process.env.SERVICE_VERSION || '1.0.0',
      apiVersion: 'v1',
      environment: process.env.NODE_ENV || 'development',
      uptime: process.uptime(),
      timestamp: new Date().toISOString()
    }
  });
});

// 服务状态检查
router.get('/status', async (req, res) => {
  try {
    const mongoose = require('mongoose');
    const redisClient = require('../config/redis');
    
    const status = {
      service: 'matching-service',
      status: 'healthy',
      timestamp: new Date().toISOString(),
      checks: {
        database: {
          status: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
          readyState: mongoose.connection.readyState
        },
        redis: {
          status: redisClient.isHealthy() ? 'connected' : 'disconnected'
        },
        memory: {
          used: Math.round(process.memoryUsage().heapUsed / 1024 / 1024) + ' MB',
          total: Math.round(process.memoryUsage().heapTotal / 1024 / 1024) + ' MB'
        },
        uptime: Math.round(process.uptime()) + ' seconds'
      }
    };

    // 检查是否有任何服务不健康
    const isHealthy = status.checks.database.status === 'connected' && 
                     status.checks.redis.status === 'connected';
    
    if (!isHealthy) {
      status.status = 'unhealthy';
      return res.status(503).json({
        success: false,
        data: status
      });
    }

    res.json({
      success: true,
      data: status
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: {
        message: '服务状态检查失败',
        code: 'STATUS_CHECK_FAILED'
      },
      data: {
        service: 'matching-service',
        status: 'error',
        timestamp: new Date().toISOString(),
        error: error.message
      }
    });
  }
});

// 挂载子路由
router.use('/teams', teamsRouter);
router.use('/matching', matchingRouter);

// 404处理 - 放在所有路由之后
router.use('*', (req, res) => {
  res.status(404).json({
    success: false,
    error: {
      message: `路由 ${req.method} ${req.originalUrl} 不存在`,
      code: 'ROUTE_NOT_FOUND'
    }
  });
});

module.exports = router;