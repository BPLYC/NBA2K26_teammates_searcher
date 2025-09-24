const express = require('express');
const rateLimit = require('express-rate-limit');
const { body, query, param } = require('express-validator');
const matchingController = require('../controllers/matchingController');
const { 
  validateRequest, 
  validateQuery, 
  validateParams,
  requireTeamMember,
  requireTeamCaptain
} = require('../middleware/errorHandler');

const router = express.Router();

// 速率限制配置
const matchingLimiter = rateLimit({
  windowMs: 5 * 60 * 1000, // 5分钟
  max: 20, // 最多20次匹配请求
  message: {
    success: false,
    error: {
      message: '匹配请求过于频繁，请稍后再试',
      code: 'RATE_LIMIT_EXCEEDED'
    }
  },
  standardHeaders: true,
  legacyHeaders: false
});

const inviteLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, // 10分钟
  max: 30, // 最多30次邀请
  message: {
    success: false,
    error: {
      message: '邀请过于频繁，请稍后再试',
      code: 'RATE_LIMIT_EXCEEDED'
    }
  },
  standardHeaders: true,
  legacyHeaders: false
});

const applicationLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, // 10分钟
  max: 20, // 最多20次申请
  message: {
    success: false,
    error: {
      message: '申请过于频繁，请稍后再试',
      code: 'RATE_LIMIT_EXCEEDED'
    }
  },
  standardHeaders: true,
  legacyHeaders: false
});

// 验证规则
const createMatchRequestValidation = [
  body('gameMode')
    .isIn(['ranked', 'casual', 'tournament', 'practice', 'competitive'])
    .withMessage('无效的游戏模式'),
  
  body('preferredPositions')
    .optional()
    .isArray()
    .withMessage('偏好位置必须是数组'),
  
  body('preferredPositions.*')
    .optional()
    .isIn(['PG', 'SG', 'SF', 'PF', 'C'])
    .withMessage('无效的位置'),
  
  body('skillLevelRange.min')
    .optional()
    .isInt({ min: 0, max: 100 })
    .withMessage('最低技能水平必须在0-100之间'),
  
  body('skillLevelRange.max')
    .optional()
    .isInt({ min: 0, max: 100 })
    .withMessage('最高技能水平必须在0-100之间'),
  
  body('preferredPlayTime')
    .optional()
    .isArray()
    .withMessage('偏好游戏时间必须是数组'),
  
  body('preferredRegion')
    .optional()
    .trim()
    .isLength({ min: 1, max: 50 })
    .withMessage('偏好地区长度必须在1-50个字符之间'),
  
  body('maxTeamSize')
    .optional()
    .isInt({ min: 2, max: 10 })
    .withMessage('最大队伍人数必须在2-10之间'),
  
  body('priority')
    .optional()
    .isIn(['low', 'normal', 'high', 'urgent'])
    .withMessage('无效的优先级'),
  
  body('autoAccept')
    .optional()
    .isBoolean()
    .withMessage('自动接受必须是布尔值')
];

const getRecommendedPlayersValidation = [
  query('gameMode')
    .optional()
    .isIn(['ranked', 'casual', 'tournament', 'practice', 'competitive'])
    .withMessage('无效的游戏模式'),
  
  query('position')
    .optional()
    .isIn(['PG', 'SG', 'SF', 'PF', 'C'])
    .withMessage('无效的位置'),
  
  query('skillLevelMin')
    .optional()
    .isInt({ min: 0, max: 100 })
    .withMessage('最低技能水平必须在0-100之间'),
  
  query('skillLevelMax')
    .optional()
    .isInt({ min: 0, max: 100 })
    .withMessage('最高技能水平必须在0-100之间'),
  
  query('limit')
    .optional()
    .isInt({ min: 1, max: 50 })
    .withMessage('返回数量必须在1-50之间')
];

const inviteUserValidation = [
  body('userId')
    .isMongoId()
    .withMessage('无效的用户ID'),
  
  body('teamId')
    .isMongoId()
    .withMessage('无效的队伍ID'),
  
  body('message')
    .optional()
    .trim()
    .isLength({ max: 200 })
    .withMessage('邀请消息不能超过200个字符')
];

const respondInvitationValidation = [
  body('accept')
    .isBoolean()
    .withMessage('接受状态必须是布尔值'),
  
  body('message')
    .optional()
    .trim()
    .isLength({ max: 200 })
    .withMessage('回复消息不能超过200个字符')
];

const applyToTeamValidation = [
  body('teamId')
    .isMongoId()
    .withMessage('无效的队伍ID'),
  
  body('message')
    .optional()
    .trim()
    .isLength({ max: 200 })
    .withMessage('申请消息不能超过200个字符'),
  
  body('preferredPosition')
    .optional()
    .isIn(['PG', 'SG', 'SF', 'PF', 'C'])
    .withMessage('无效的位置')
];

const handleApplicationValidation = [
  body('accept')
    .isBoolean()
    .withMessage('接受状态必须是布尔值'),
  
  body('message')
    .optional()
    .trim()
    .isLength({ max: 200 })
    .withMessage('回复消息不能超过200个字符')
];

const matchRequestIdValidation = [
  param('requestId')
    .isMongoId()
    .withMessage('无效的匹配请求ID')
];

const invitationIdValidation = [
  param('invitationId')
    .isMongoId()
    .withMessage('无效的邀请ID')
];

const applicationIdValidation = [
  param('applicationId')
    .isMongoId()
    .withMessage('无效的申请ID')
];

// 路由定义

/**
 * @route   POST /api/matching/requests
 * @desc    创建匹配请求
 * @access  Private
 */
router.post('/requests',
  matchingLimiter,
  createMatchRequestValidation,
  validateRequest,
  matchingController.createMatchRequest
);

/**
 * @route   DELETE /api/matching/requests/:requestId
 * @desc    取消匹配请求
 * @access  Private
 */
router.delete('/requests/:requestId',
  matchRequestIdValidation,
  validateParams,
  matchingController.cancelMatchRequest
);

/**
 * @route   GET /api/matching/requests/:requestId
 * @desc    获取匹配请求状态
 * @access  Private
 */
router.get('/requests/:requestId',
  matchRequestIdValidation,
  validateParams,
  matchingController.getMatchRequestStatus
);

/**
 * @route   GET /api/matching/history
 * @desc    获取匹配历史
 * @access  Private
 */
router.get('/history',
  matchingController.getMatchHistory
);

/**
 * @route   GET /api/matching/recommended-players
 * @desc    获取推荐队员
 * @access  Private
 */
router.get('/recommended-players',
  getRecommendedPlayersValidation,
  validateQuery,
  matchingController.getRecommendedPlayers
);

/**
 * @route   POST /api/matching/invite
 * @desc    邀请用户加入队伍
 * @access  Private (队长)
 */
router.post('/invite',
  inviteLimiter,
  inviteUserValidation,
  validateRequest,
  requireTeamCaptain(),
  matchingController.invitePlayer
);

/**
 * @route   POST /api/matching/invitations/:invitationId/respond
 * @desc    响应队伍邀请
 * @access  Private
 */
router.post('/invitations/:invitationId/respond',
  invitationIdValidation,
  respondInvitationValidation,
  validateParams,
  validateRequest,
  matchingController.respondToInvitation
);

/**
 * @route   POST /api/matching/apply
 * @desc    申请加入队伍
 * @access  Private
 */
router.post('/apply',
  applicationLimiter,
  applyToTeamValidation,
  validateRequest,
  matchingController.applyToTeam
);

/**
 * @route   POST /api/matching/applications/:applicationId/handle
 * @desc    处理加入申请
 * @access  Private (队长)
 */
router.post('/applications/:applicationId/handle',
  applicationIdValidation,
  handleApplicationValidation,
  validateParams,
  validateRequest,
  requireTeamCaptain(),
  matchingController.handleApplication
);

/**
 * @route   GET /api/matching/stats
 * @desc    获取匹配统计信息
 * @access  Private
 */
router.get('/stats',
  matchingController.getMatchingStats
);

/**
 * @route   POST /api/matching/trigger
 * @desc    手动触发匹配
 * @access  Private (管理员)
 */
router.post('/trigger',
  matchingController.triggerMatching
);

/**
 * @route   GET /api/matching/requests
 * @desc    获取用户的匹配请求列表
 * @access  Private
 */
router.get('/requests',
  matchingController.getUserMatchRequests
);

/**
 * @route   GET /api/matching/invitations
 * @desc    获取用户收到的邀请列表
 * @access  Private
 */
router.get('/invitations',
  matchingController.getUserInvitations
);

/**
 * @route   GET /api/matching/applications
 * @desc    获取用户发出的申请列表
 * @access  Private
 */
router.get('/applications',
  matchingController.getUserApplications
);

module.exports = router;