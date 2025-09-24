const express = require('express');
const rateLimit = require('express-rate-limit');
const { body, query, param } = require('express-validator');
const teamController = require('../controllers/teamController');
const { 
  validateRequest, 
  validateQuery, 
  validateParams,
  requireTeamMember,
  requireTeamCaptain
} = require('../middleware/errorHandler');

const router = express.Router();

// 速率限制配置 - 临时禁用用于测试
const createTeamLimiter = (req, res, next) => {
  // 临时禁用频率限制
  next();
};

const joinTeamLimiter = rateLimit({
  windowMs: 5 * 60 * 1000, // 5分钟
  max: 10, // 最多加入10次
  message: {
    success: false,
    error: {
      message: '加入队伍过于频繁，请稍后再试',
      code: 'RATE_LIMIT_EXCEEDED'
    }
  },
  standardHeaders: true,
  legacyHeaders: false
});

const searchLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1分钟
  max: 30, // 最多搜索30次
  message: {
    success: false,
    error: {
      message: '搜索过于频繁，请稍后再试',
      code: 'RATE_LIMIT_EXCEEDED'
    }
  },
  standardHeaders: true,
  legacyHeaders: false
});

// 验证规则
const createTeamValidation = [
  body('name')
    .trim()
    .isLength({ min: 2, max: 30 })
    .withMessage('队伍名称长度必须在2-30个字符之间'),
  
  body('description')
    .optional()
    .trim()
    .isLength({ max: 200 })
    .withMessage('队伍描述不能超过200个字符'),
  
  body('gameMode')
    .isIn(['ranked', 'casual', 'tournament', 'practice', 'competitive'])
    .withMessage('无效的游戏模式'),
  
  body('maxMembers')
    .isInt({ min: 2, max: 10 })
    .withMessage('队伍最大人数必须在2-10之间'),
  
  body('neededPositions')
    .optional()
    .isArray()
    .withMessage('需要的位置必须是数组'),
  
  body('neededPositions.*')
    .optional()
    .isIn(['PG', 'SG', 'SF', 'PF', 'C'])
    .withMessage('无效的位置'),
  
  body('requirements.minSkillLevel')
    .optional()
    .isInt({ min: 0, max: 100 })
    .withMessage('最低技能要求必须在0-100之间'),
  
  body('requirements.maxSkillLevel')
    .optional()
    .isInt({ min: 0, max: 100 })
    .withMessage('最高技能要求必须在0-100之间'),
  
  body('preferredPlayTime')
    .optional()
    .isArray()
    .withMessage('偏好游戏时间必须是数组'),
  
  body('tags')
    .optional()
    .isArray()
    .withMessage('标签必须是数组'),
  
  body('tags.*')
    .optional()
    .trim()
    .isLength({ min: 1, max: 20 })
    .withMessage('标签长度必须在1-20个字符之间')
];

const updateTeamValidation = [
  body('name')
    .optional()
    .trim()
    .isLength({ min: 2, max: 30 })
    .withMessage('队伍名称长度必须在2-30个字符之间'),
  
  body('description')
    .optional()
    .trim()
    .isLength({ max: 200 })
    .withMessage('队伍描述不能超过200个字符'),
  
  body('gameMode')
    .optional()
    .isIn(['ranked', 'casual', 'tournament', 'practice', 'competitive'])
    .withMessage('无效的游戏模式'),
  
  body('maxMembers')
    .optional()
    .isInt({ min: 2, max: 10 })
    .withMessage('队伍最大人数必须在2-10之间'),
  
  body('neededPositions')
    .optional()
    .isArray()
    .withMessage('需要的位置必须是数组'),
  
  body('requirements.minSkillLevel')
    .optional()
    .isInt({ min: 0, max: 100 })
    .withMessage('最低技能要求必须在0-100之间'),
  
  body('requirements.maxSkillLevel')
    .optional()
    .isInt({ min: 0, max: 100 })
    .withMessage('最高技能要求必须在0-100之间')
];

const searchTeamsValidation = [
  query('gameMode')
    .optional()
    .isIn(['ranked', 'casual', 'tournament', 'practice', 'competitive'])
    .withMessage('无效的游戏模式'),
  
  query('skillLevelMin')
    .optional()
    .isInt({ min: 0, max: 100 })
    .withMessage('最低技能水平必须在0-100之间'),
  
  query('skillLevelMax')
    .optional()
    .isInt({ min: 0, max: 100 })
    .withMessage('最高技能水平必须在0-100之间'),
  
  query('page')
    .optional()
    .isInt({ min: 1 })
    .withMessage('页码必须大于0'),
  
  query('limit')
    .optional()
    .isInt({ min: 1, max: 50 })
    .withMessage('每页数量必须在1-50之间')
];

const teamIdValidation = [
  param('teamId')
    .isMongoId()
    .withMessage('无效的队伍ID')
];

const memberIdValidation = [
  param('memberId')
    .isMongoId()
    .withMessage('无效的用户ID')
];

const transferCaptainValidation = [
  body('newCaptainId')
    .isMongoId()
    .withMessage('无效的新队长ID')
];

// 路由定义

/**
 * @route   POST /api/teams
 * @desc    创建队伍
 * @access  Private
 */
router.post('/',
  createTeamLimiter,
  createTeamValidation,
  validateRequest,
  teamController.createTeam
);

/**
 * @route   GET /api/teams/search
 * @desc    搜索队伍
 * @access  Private
 */
router.get('/search',
  searchLimiter,
  searchTeamsValidation,
  validateQuery,
  teamController.searchTeams
);

/**
 * @route   GET /api/teams/recommended
 * @desc    获取推荐队伍
 * @access  Private
 */
router.get('/recommended',
  teamController.getRecommendedTeams
);

/**
 * @route   GET /api/teams/my
 * @desc    获取用户的队伍列表
 * @access  Private
 */
router.get('/my',
  teamController.getUserTeams
);

/**
 * @route   GET /api/teams/:teamId
 * @desc    获取队伍详情
 * @access  Private
 */
router.get('/:teamId',
  teamIdValidation,
  validateParams,
  teamController.getTeamDetails
);

/**
 * @route   PUT /api/teams/:teamId
 * @desc    更新队伍信息
 * @access  Private (队长)
 */
router.put('/:teamId',
  teamIdValidation,
  updateTeamValidation,
  validateParams,
  validateRequest,
  requireTeamCaptain(),
  teamController.updateTeam
);

/**
 * @route   POST /api/teams/:teamId/join
 * @desc    加入队伍
 * @access  Private
 */
router.post('/:teamId/join',
  joinTeamLimiter,
  teamIdValidation,
  validateParams,
  teamController.joinTeam
);

/**
 * @route   POST /api/teams/:teamId/leave
 * @desc    离开队伍
 * @access  Private (队伍成员)
 */
router.post('/:teamId/leave',
  teamIdValidation,
  validateParams,
  requireTeamMember(),
  teamController.leaveTeam
);

/**
 * @route   DELETE /api/teams/:teamId
 * @desc    解散队伍
 * @access  Private (队长)
 */
router.delete('/:teamId',
  teamIdValidation,
  validateParams,
  requireTeamCaptain(),
  teamController.disbandTeam
);

/**
 * @route   DELETE /api/teams/:teamId/members/:memberId
 * @desc    踢出队员
 * @access  Private (队长)
 */
router.delete('/:teamId/members/:memberId',
  teamIdValidation,
  memberIdValidation,
  validateParams,
  requireTeamCaptain(),
  teamController.kickMember
);

/**
 * @route   POST /api/teams/:teamId/transfer-captain
 * @desc    转让队长
 * @access  Private (队长)
 */
router.post('/:teamId/transfer-captain',
  teamIdValidation,
  transferCaptainValidation,
  validateParams,
  validateRequest,
  requireTeamCaptain(),
  teamController.transferCaptain
);

/**
 * @route   GET /api/teams/:teamId/stats
 * @desc    获取队伍统计信息
 * @access  Private
 */
router.get('/:teamId/stats',
  teamIdValidation,
  validateParams,
  teamController.getTeamStats
);

module.exports = router;