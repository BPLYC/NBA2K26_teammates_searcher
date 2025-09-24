const express = require('express');
const router = express.Router();
const { authenticateToken, optionalAuth } = require('../middleware/auth');
const { query } = require('express-validator');
const { validateRequest } = require('../middleware/validation');
const logger = require('../utils/logger');

/**
 * @swagger
 * /api/rooms/popular:
 *   get:
 *     summary: 获取热门房间列表
 *     tags: [Rooms]
 *     parameters:
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 50
 *           default: 10
 *         description: 返回数量限制
 *     responses:
 *       200:
 *         description: 成功获取热门房间
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 data:
 *                   type: array
 *                   items:
 *                     type: object
 */
router.get('/popular',
  [
    query('limit')
      .optional()
      .isInt({ min: 1, max: 50 })
      .withMessage('限制数量必须在1-50之间')
  ],
  validateRequest,
  async (req, res) => {
    try {
      const { limit = 10 } = req.query;
      const limitNum = parseInt(limit);

      // TODO: 实现真实的热门房间查询
      // 这里先返回模拟数据
      const mockRooms = [
        {
          id: '1',
          name: '高手对决房',
          status: 'active',
          mode: 'ranked',
          currentPlayers: 8,
          maxPlayers: 10,
          tags: ['高手', '认真', '语音'],
          host: {
            id: 'host1',
            name: '篮球大师',
            avatar: '/images/avatars/user1.jpg'
          },
          rating: 4.8,
          createdAt: new Date(Date.now() - 30 * 60 * 1000) // 30分钟前
        },
        {
          id: '2',
          name: '新手友好房',
          status: 'waiting',
          mode: 'casual',
          currentPlayers: 4,
          maxPlayers: 8,
          tags: ['新手', '友好', '教学'],
          host: {
            id: 'host2',
            name: '友善教练',
            avatar: '/images/avatars/user2.jpg'
          },
          rating: 4.6,
          createdAt: new Date(Date.now() - 45 * 60 * 1000) // 45分钟前
        },
        {
          id: '3',
          name: '街头篮球',
          status: 'active',
          mode: 'street',
          currentPlayers: 6,
          maxPlayers: 6,
          tags: ['街头', '花式', '炫技'],
          host: {
            id: 'host3',
            name: '街头王者',
            avatar: '/images/avatars/user3.jpg'
          },
          rating: 4.9,
          createdAt: new Date(Date.now() - 15 * 60 * 1000) // 15分钟前
        },
        {
          id: '4',
          name: '职业联赛训练',
          status: 'active',
          mode: 'pro',
          currentPlayers: 10,
          maxPlayers: 10,
          tags: ['职业', '训练', '高强度'],
          host: {
            id: 'host4',
            name: '职业教练',
            avatar: '/images/avatars/user1.jpg'
          },
          rating: 4.7,
          createdAt: new Date(Date.now() - 60 * 60 * 1000) // 1小时前
        },
        {
          id: '5',
          name: '休闲娱乐房',
          status: 'waiting',
          mode: 'casual',
          currentPlayers: 3,
          maxPlayers: 8,
          tags: ['休闲', '娱乐', '轻松'],
          host: {
            id: 'host5',
            name: '休闲玩家',
            avatar: '/images/avatars/user2.jpg'
          },
          rating: 4.5,
          createdAt: new Date(Date.now() - 20 * 60 * 1000) // 20分钟前
        }
      ];

      const rooms = mockRooms.slice(0, limitNum);

      logger.info('获取热门房间', { limit: limitNum, count: rooms.length });

      res.json({
        success: true,
        data: rooms
      });
    } catch (error) {
      logger.error('获取热门房间失败', { error: error.message });
      res.status(500).json({
        success: false,
        message: '获取热门房间失败'
      });
    }
  }
);

module.exports = router;