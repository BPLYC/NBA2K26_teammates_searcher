const express = require('express');
const router = express.Router();
const { authenticateToken, optionalAuth } = require('../middleware/auth');
const logger = require('../utils/logger');

/**
 * @swagger
 * /api/stats/overview:
 *   get:
 *     summary: 获取系统概览统计
 *     tags: [Stats]
 *     responses:
 *       200:
 *         description: 成功获取统计数据
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 data:
 *                   type: object
 *                   properties:
 *                     onlineUsers:
 *                       type: number
 *                     activeRooms:
 *                       type: number
 *                     todayMatches:
 *                       type: number
 *                     totalUsers:
 *                       type: number
 */
router.get('/overview', async (req, res) => {
  try {
    // TODO: 实现真实的统计数据查询
    // 这里先返回模拟数据
    const stats = {
      onlineUsers: Math.floor(Math.random() * 2000) + 1000,
      activeRooms: Math.floor(Math.random() * 100) + 50,
      todayMatches: Math.floor(Math.random() * 1000) + 500,
      totalUsers: Math.floor(Math.random() * 50000) + 10000
    };

    logger.info('获取系统统计概览', { stats });

    res.json({
      success: true,
      data: stats
    });
  } catch (error) {
    logger.error('获取统计数据失败', { error: error.message });
    res.status(500).json({
      success: false,
      message: '获取统计数据失败'
    });
  }
});

module.exports = router;