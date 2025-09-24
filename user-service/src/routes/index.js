const express = require('express');
const authRoutes = require('./auth');
const userRoutes = require('./users');

const router = express.Router();

// 健康检查路由
router.get('/health', (req, res) => {
  res.status(200).json({
    success: true,
    message: '用户服务运行正常',
    timestamp: new Date().toISOString(),
    service: 'user-service',
    version: process.env.npm_package_version || '1.0.0'
  });
});

// API版本信息
router.get('/version', (req, res) => {
  res.status(200).json({
    success: true,
    data: {
      service: 'user-service',
      version: process.env.npm_package_version || '1.0.0',
      apiVersion: 'v1',
      nodeVersion: process.version,
      environment: process.env.NODE_ENV || 'development',
      uptime: process.uptime()
    }
  });
});

// 挂载路由
router.use('/auth', authRoutes);
router.use('/users', userRoutes);

module.exports = router;