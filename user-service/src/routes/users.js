const express = require('express');
const rateLimit = require('express-rate-limit');
const userController = require('../controllers/userController');
const { authenticateToken, optionalAuth } = require('../middleware/auth');
const { body, param, query, validationResult } = require('express-validator');
const { BusinessError } = require('../middleware/errorHandler');

const router = express.Router();

// 搜索限流：每分钟最多30次搜索
const searchLimiter = rateLimit({
  windowMs: 60 * 1000, // 1分钟
  max: 30,
  message: {
    error: '搜索请求过于频繁，请稍后再试',
    code: 'SEARCH_RATE_LIMIT_EXCEEDED'
  }
});

// 更新资料限流：每分钟最多5次更新
const updateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1分钟
  max: 5,
  message: {
    error: '更新请求过于频繁，请稍后再试',
    code: 'UPDATE_RATE_LIMIT_EXCEEDED'
  }
});

// 验证中间件
const validateRequest = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const errorMessages = errors.array().map(error => error.msg).join(', ');
    throw new BusinessError(`参数验证失败: ${errorMessages}`, 'VALIDATION_ERROR');
  }
  next();
};

/**
 * @route   PUT /api/users/profile
 * @desc    更新用户资料
 * @access  Private
 */
router.put('/profile',
  authenticateToken,
  updateLimiter,
  [
    body('nickname')
      .optional()
      .isLength({ min: 1, max: 50 })
      .withMessage('昵称长度必须在1-50字符之间')
      .matches(/^[a-zA-Z0-9\u4e00-\u9fa5_-]+$/)
      .withMessage('昵称只能包含中文、英文、数字、下划线和连字符'),
    body('bio')
      .optional()
      .isLength({ max: 200 })
      .withMessage('个人简介不能超过200字符'),
    body('birthday')
      .optional()
      .isISO8601()
      .withMessage('生日格式无效'),
    body('city')
      .optional()
      .isLength({ min: 1, max: 50 })
      .withMessage('城市名称长度必须在1-50字符之间'),
    body('province')
      .optional()
      .isLength({ min: 1, max: 50 })
      .withMessage('省份名称长度必须在1-50字符之间')
  ],
  validateRequest,
  userController.updateProfile
);

/**
 * @route   GET /api/users/:userId
 * @desc    获取用户详细信息
 * @access  Public (可选认证)
 */
router.get('/:userId',
  optionalAuth,
  [
    param('userId')
      .isMongoId()
      .withMessage('用户ID格式无效')
  ],
  validateRequest,
  userController.getUserProfile
);

/**
 * @route   GET /api/users
 * @desc    搜索用户
 * @access  Public
 */
router.get('/',
  searchLimiter,
  [
    query('keyword')
      .optional()
      .isLength({ min: 1, max: 50 })
      .withMessage('搜索关键词长度必须在1-50字符之间'),
    query('city')
      .optional()
      .isLength({ min: 1, max: 50 })
      .withMessage('城市名称长度必须在1-50字符之间'),
    query('positions')
      .optional()
      .custom((value) => {
        const validPositions = ['PG', 'SG', 'SF', 'PF', 'C'];
        const positions = Array.isArray(value) ? value : value.split(',');
        return positions.every(pos => validPositions.includes(pos.trim()));
      })
      .withMessage('位置参数无效'),
    query('playStyle')
      .optional()
      .isIn(['casual', 'competitive', 'balanced'])
      .withMessage('游戏风格参数无效'),
    query('page')
      .optional()
      .isInt({ min: 1 })
      .withMessage('页码必须是大于0的整数'),
    query('limit')
      .optional()
      .isInt({ min: 1, max: 50 })
      .withMessage('每页数量必须在1-50之间')
  ],
  validateRequest,
  userController.searchUsers
);

/**
 * @route   GET /api/users/:userId/status
 * @desc    获取用户活跃状态
 * @access  Public
 */
router.get('/:userId/status',
  [
    param('userId')
      .isMongoId()
      .withMessage('用户ID格式无效')
  ],
  validateRequest,
  userController.getUserActiveStatus
);

/**
 * @route   POST /api/users/batch
 * @desc    批量获取用户基本信息
 * @access  Private
 */
router.post('/batch',
  authenticateToken,
  [
    body('userIds')
      .isArray({ min: 1, max: 50 })
      .withMessage('用户ID列表必须是1-50个元素的数组'),
    body('userIds.*')
      .isMongoId()
      .withMessage('用户ID格式无效')
  ],
  validateRequest,
  userController.getBatchUserInfo
);

/**
 * @route   PUT /api/users/game-settings
 * @desc    更新用户游戏设置
 * @access  Private
 */
router.put('/game-settings',
  authenticateToken,
  updateLimiter,
  [
    body('preferredPositions')
      .optional()
      .isArray({ min: 1, max: 5 })
      .withMessage('偏好位置必须是1-5个元素的数组'),
    body('preferredPositions.*')
      .isIn(['PG', 'SG', 'SF', 'PF', 'C'])
      .withMessage('位置参数无效'),
    body('playStyle')
      .optional()
      .isIn(['casual', 'competitive', 'balanced'])
      .withMessage('游戏风格参数无效'),
    body('skillLevel')
      .optional()
      .isInt({ min: 1, max: 100 })
      .withMessage('技能等级必须在1-100之间'),
    body('preferredModes')
      .optional()
      .isArray({ min: 1 })
      .withMessage('偏好模式必须是数组'),
    body('preferredModes.*')
      .isIn(['park', 'rec', 'proam', 'mycareer', 'playground', 'tournament'])
      .withMessage('游戏模式参数无效')
  ],
  validateRequest,
  userController.updateGameSettings
);

/**
 * @route   PUT /api/users/privacy-settings
 * @desc    更新用户隐私设置
 * @access  Private
 */
router.put('/privacy-settings',
  authenticateToken,
  updateLimiter,
  [
    body('showPhone')
      .optional()
      .isBoolean()
      .withMessage('显示手机号设置必须是布尔值'),
    body('showGameProfile')
      .optional()
      .isBoolean()
      .withMessage('显示游戏资料设置必须是布尔值'),
    body('showLocation')
      .optional()
      .isBoolean()
      .withMessage('显示位置设置必须是布尔值'),
    body('allowSearch')
      .optional()
      .isBoolean()
      .withMessage('允许搜索设置必须是布尔值'),
    body('allowTeamInvite')
      .optional()
      .isBoolean()
      .withMessage('允许组队邀请设置必须是布尔值')
  ],
  validateRequest,
  userController.updatePrivacySettings
);

/**
 * @route   PUT /api/users/notification-settings
 * @desc    更新用户通知设置
 * @access  Private
 */
router.put('/notification-settings',
  authenticateToken,
  updateLimiter,
  [
    body('teamInvite')
      .optional()
      .isBoolean()
      .withMessage('组队邀请通知设置必须是布尔值'),
    body('matchFound')
      .optional()
      .isBoolean()
      .withMessage('匹配成功通知设置必须是布尔值'),
    body('chatMessage')
      .optional()
      .isBoolean()
      .withMessage('聊天消息通知设置必须是布尔值'),
    body('systemNotice')
      .optional()
      .isBoolean()
      .withMessage('系统通知设置必须是布尔值')
  ],
  validateRequest,
  userController.updateNotificationSettings
);

/**
 * @route   GET /api/users/recommended
 * @desc    获取用户推荐
 * @access  Private
 */
router.get('/recommended',
  authenticateToken,
  [
    query('limit')
      .optional()
      .isInt({ min: 1, max: 20 })
      .withMessage('推荐数量必须在1-20之间')
  ],
  validateRequest,
  userController.getRecommendedUsers
);

/**
 * @route   POST /api/users/:userId/report
 * @desc    举报用户
 * @access  Private
 */
router.post('/:userId/report',
  authenticateToken,
  [
    param('userId')
      .isMongoId()
      .withMessage('用户ID格式无效'),
    body('reason')
      .isIn(['inappropriate_content', 'harassment', 'cheating', 'spam', 'other'])
      .withMessage('举报原因无效'),
    body('description')
      .optional()
      .isLength({ max: 500 })
      .withMessage('举报描述不能超过500字符')
  ],
  validateRequest,
  userController.reportUser
);

module.exports = router;