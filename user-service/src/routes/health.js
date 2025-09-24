const express = require('express');
const router = express.Router();
const logger = require('../utils/logger');

/**
 * @swagger
 * /health:
 *   get:
 *     summary: 健康检查
 *     tags: [Health]
 *     responses:
 *       200:
 *         description: 服务正常
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: ok
 *                 timestamp:
 *                   type: string
 *                   format: date-time
 *                 service:
 *                   type: string
 *                   example: user-service
 *                 version:
 *                   type: string
 *                   example: 1.0.0
 *                 uptime:
 *                   type: number
 *                   description: 服务运行时间（秒）
 */
router.get('/', (req, res) => {
  try {
    const healthCheck = {
      status: 'ok',
      timestamp: new Date().toISOString(),
      service: 'user-service',
      version: process.env.npm_package_version || '1.0.0',
      uptime: process.uptime(),
      environment: process.env.NODE_ENV || 'development'
    };

    logger.info('健康检查', healthCheck);
    res.status(200).json(healthCheck);
  } catch (error) {
    logger.error('健康检查失败', { error: error.message });
    res.status(503).json({
      status: 'error',
      timestamp: new Date().toISOString(),
      service: 'user-service',
      error: error.message
    });
  }
});

/**
 * @swagger
 * /health/ready:
 *   get:
 *     summary: 就绪检查
 *     tags: [Health]
 *     responses:
 *       200:
 *         description: 服务就绪
 *       503:
 *         description: 服务未就绪
 */
router.get('/ready', async (req, res) => {
  try {
    // TODO: 检查数据库连接、Redis连接等依赖服务
    const checks = {
      database: 'ok', // 实际应该检查数据库连接
      redis: 'ok',    // 实际应该检查Redis连接
      memory: process.memoryUsage(),
      cpu: process.cpuUsage()
    };

    logger.info('就绪检查', checks);
    res.status(200).json({
      status: 'ready',
      timestamp: new Date().toISOString(),
      checks
    });
  } catch (error) {
    logger.error('就绪检查失败', { error: error.message });
    res.status(503).json({
      status: 'not ready',
      timestamp: new Date().toISOString(),
      error: error.message
    });
  }
});

module.exports = router;