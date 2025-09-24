const express = require('express');
const router = express.Router();
const { authenticateToken, optionalAuth } = require('../middleware/auth');
const { query } = require('express-validator');
const { validateRequest } = require('../middleware/validation');
const logger = require('../utils/logger');

/**
 * @swagger
 * /api/activity/recent:
 *   get:
 *     summary: 获取最近活动列表
 *     tags: [Activity]
 *     parameters:
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 20
 *           default: 5
 *         description: 返回数量限制
 *     responses:
 *       200:
 *         description: 成功获取最近活动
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
router.get('/recent',
  [
    query('limit')
      .optional()
      .isInt({ min: 1, max: 20 })
      .withMessage('限制数量必须在1-20之间')
  ],
  validateRequest,
  async (req, res) => {
    try {
      const { limit = 5 } = req.query;
      const limitNum = parseInt(limit);

      // TODO: 实现真实的活动数据查询
      // 这里先返回模拟数据
      const mockActivities = [
        {
          id: '1',
          type: 'match',
          title: '匹配成功',
          description: '你已成功匹配到队友，快去开始游戏吧！',
          createdAt: new Date(Date.now() - 5 * 60 * 1000), // 5分钟前
          targetId: 'match1',
          user: {
            id: 'user1',
            name: '系统',
            avatar: '/images/system-avatar.png'
          }
        },
        {
          id: '2',
          type: 'room',
          title: '房间邀请',
          description: '篮球大师邀请你加入高手对决房',
          createdAt: new Date(Date.now() - 10 * 60 * 1000), // 10分钟前
          targetId: 'room1',
          user: {
            id: 'host1',
            name: '篮球大师',
            avatar: '/images/avatars/user1.jpg'
          }
        },
        {
          id: '3',
          type: 'player',
          title: '新队友',
          description: '科比布莱恩特关注了你',
          createdAt: new Date(Date.now() - 60 * 60 * 1000), // 1小时前
          targetId: 'player1',
          user: {
            id: 'player1',
            name: '科比布莱恩特',
            avatar: '/images/avatars/user1.jpg'
          }
        },
        {
          id: '4',
          type: 'system',
          title: '系统通知',
          description: '你的等级已提升至88级',
          createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000), // 2小时前
          targetId: 'system1',
          user: {
            id: 'system',
            name: '系统',
            avatar: '/images/system-avatar.png'
          }
        },
        {
          id: '5',
          type: 'achievement',
          title: '成就解锁',
          description: '恭喜你解锁了"连胜王者"成就',
          createdAt: new Date(Date.now() - 24 * 60 * 60 * 1000), // 1天前
          targetId: 'achievement1',
          user: {
            id: 'system',
            name: '系统',
            avatar: '/images/system-avatar.png'
          }
        },
        {
          id: '6',
          type: 'match',
          title: '比赛结束',
          description: '你在排位赛中获得了胜利，获得了25积分',
          createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000), // 25小时前
          targetId: 'match2',
          user: {
            id: 'system',
            name: '系统',
            avatar: '/images/system-avatar.png'
          }
        },
        {
          id: '7',
          type: 'room',
          title: '房间创建',
          description: '你成功创建了新手友好房',
          createdAt: new Date(Date.now() - 26 * 60 * 60 * 1000), // 26小时前
          targetId: 'room2',
          user: {
            id: 'system',
            name: '系统',
            avatar: '/images/system-avatar.png'
          }
        }
      ];

      const activities = mockActivities.slice(0, limitNum);

      logger.info('获取最近活动', { limit: limitNum, count: activities.length });

      res.json({
        success: true,
        data: activities
      });
    } catch (error) {
      logger.error('获取最近活动失败', { error: error.message });
      res.status(500).json({
        success: false,
        message: '获取最近活动失败'
      });
    }
  }
);

module.exports = router;