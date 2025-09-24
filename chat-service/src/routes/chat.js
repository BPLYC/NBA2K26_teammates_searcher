const express = require('express');
const rateLimit = require('express-rate-limit');
const { body, param, query } = require('express-validator');
const chatController = require('../controllers/chatController');
const { authMiddleware } = require('../middleware/auth');
const errorHandler = require('../middleware/errorHandler');

const router = express.Router();

// 速率限制配置（测试期间暂时禁用）
const createRoomLimit = (req, res, next) => {
  next(); // 直接通过，不进行频率限制
};

const sendMessageLimit = rateLimit({
  windowMs: 1 * 60 * 1000, // 1分钟
  max: 60, // 最多发送60条消息
  message: {
    success: false,
    message: '发送消息过于频繁，请稍后再试'
  },
  standardHeaders: true,
  legacyHeaders: false
});

const searchLimit = rateLimit({
  windowMs: 1 * 60 * 1000, // 1分钟
  max: 30, // 最多搜索30次
  message: {
    success: false,
    message: '搜索过于频繁，请稍后再试'
  },
  standardHeaders: true,
  legacyHeaders: false
});

// 验证规则
const createChatRoomValidation = [
  body('name')
    .trim()
    .isLength({ min: 1, max: 50 })
    .withMessage('房间名称长度必须在1-50个字符之间'),
  body('description')
    .optional()
    .trim()
    .isLength({ max: 200 })
    .withMessage('房间描述不能超过200个字符'),
  body('type')
    .optional()
    .isIn(['group', 'private', 'team'])
    .withMessage('房间类型无效'),
  body('members')
    .optional()
    .isArray()
    .withMessage('成员列表必须是数组'),
  body('members.*.userId')
    .optional()
    .isMongoId()
    .withMessage('用户ID格式无效'),
  body('isPrivate')
    .optional()
    .isBoolean()
    .withMessage('isPrivate必须是布尔值'),
  body('maxMembers')
    .optional()
    .isInt({ min: 2, max: 1000 })
    .withMessage('最大成员数必须在2-1000之间')
];

const updateChatRoomValidation = [
  param('roomId')
    .isUUID()
    .withMessage('房间ID格式无效'),
  body('name')
    .optional()
    .trim()
    .isLength({ min: 1, max: 50 })
    .withMessage('房间名称长度必须在1-50个字符之间'),
  body('description')
    .optional()
    .trim()
    .isLength({ max: 200 })
    .withMessage('房间描述不能超过200个字符'),
  body('avatar')
    .optional()
    .isURL()
    .withMessage('头像URL格式无效')
];

const sendMessageValidation = [
  param('roomId')
    .isUUID()
    .withMessage('房间ID格式无效'),
  body('content')
    .trim()
    .isLength({ min: 1, max: 2000 })
    .withMessage('消息内容长度必须在1-2000个字符之间'),
  body('messageType')
    .optional()
    .isIn(['text', 'image', 'video', 'audio', 'file', 'location', 'system'])
    .withMessage('消息类型无效'),
  body('replyTo')
    .optional()
    .isUUID()
    .withMessage('回复消息ID格式无效')
];

const inviteUsersValidation = [
  param('roomId')
    .isUUID()
    .withMessage('房间ID格式无效'),
  body('userIds')
    .isArray({ min: 1 })
    .withMessage('用户ID列表不能为空'),
  body('userIds.*')
    .isMongoId()
    .withMessage('用户ID格式无效')
];

const setUserRoleValidation = [
  param('roomId')
    .isUUID()
    .withMessage('房间ID格式无效'),
  param('userId')
    .isMongoId()
    .withMessage('用户ID格式无效'),
  body('role')
    .isIn(['member', 'admin', 'owner'])
    .withMessage('用户角色无效')
];

const markReadValidation = [
  body('messageIds')
    .isArray({ min: 1 })
    .withMessage('消息ID列表不能为空'),
  body('messageIds.*')
    .isUUID()
    .withMessage('消息ID格式无效')
];

const editMessageValidation = [
  param('messageId')
    .isUUID()
    .withMessage('消息ID格式无效'),
  body('content')
    .trim()
    .isLength({ min: 1, max: 2000 })
    .withMessage('消息内容长度必须在1-2000个字符之间')
];

const forwardMessageValidation = [
  param('messageId')
    .isUUID()
    .withMessage('消息ID格式无效'),
  body('targetRoomIds')
    .isArray({ min: 1 })
    .withMessage('目标房间ID列表不能为空'),
  body('targetRoomIds.*')
    .isUUID()
    .withMessage('房间ID格式无效')
];

const createPrivateChatValidation = [
  body('targetUserId')
    .isMongoId()
    .withMessage('目标用户ID格式无效')
];

// 应用认证中间件
router.use(authMiddleware);

// 聊天室管理路由
router.post('/rooms', 
  createRoomLimit,
  createChatRoomValidation,
  errorHandler.validateRequest,
  chatController.createChatRoom
);

router.get('/rooms', 
  query('type').optional().isIn(['group', 'private', 'team']),
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 100 }),
  query('keyword').optional().trim().isLength({ max: 50 }),
  errorHandler.validateRequest,
  chatController.getUserChatRooms
);

router.get('/rooms/:roomId',
  param('roomId').isUUID().withMessage('房间ID格式无效'),
  errorHandler.validateRequest,
  chatController.getChatRoom
);

router.put('/rooms/:roomId',
  updateChatRoomValidation,
  errorHandler.validateRequest,
  chatController.updateChatRoom
);

router.delete('/rooms/:roomId',
  param('roomId').isUUID().withMessage('房间ID格式无效'),
  errorHandler.validateRequest,
  chatController.deleteChatRoom
);

router.post('/rooms/:roomId/join',
  param('roomId').isUUID().withMessage('房间ID格式无效'),
  errorHandler.validateRequest,
  chatController.joinChatRoom
);

router.post('/rooms/:roomId/leave',
  param('roomId').isUUID().withMessage('房间ID格式无效'),
  errorHandler.validateRequest,
  chatController.leaveChatRoom
);

// 成员管理路由
router.post('/rooms/:roomId/invite',
  inviteUsersValidation,
  errorHandler.validateRequest,
  chatController.inviteUsers
);

router.delete('/rooms/:roomId/members/:userId',
  param('roomId').isUUID().withMessage('房间ID格式无效'),
  param('userId').isMongoId().withMessage('用户ID格式无效'),
  errorHandler.validateRequest,
  chatController.kickUser
);

router.put('/rooms/:roomId/members/:userId/role',
  setUserRoleValidation,
  errorHandler.validateRequest,
  chatController.setUserRole
);

router.post('/rooms/:roomId/members/:userId/mute',
  param('roomId').isUUID().withMessage('房间ID格式无效'),
  param('userId').isMongoId().withMessage('用户ID格式无效'),
  body('duration').optional().isInt({ min: 0 }).withMessage('禁言时长必须是非负整数'),
  errorHandler.validateRequest,
  chatController.muteUser
);

router.delete('/rooms/:roomId/members/:userId/mute',
  param('roomId').isUUID().withMessage('房间ID格式无效'),
  param('userId').isMongoId().withMessage('用户ID格式无效'),
  errorHandler.validateRequest,
  chatController.unmuteUser
);

// 消息相关路由
router.post('/rooms/:roomId/messages',
  sendMessageLimit,
  sendMessageValidation,
  errorHandler.validateRequest,
  chatController.sendMessage
);

router.get('/rooms/:roomId/messages',
  param('roomId').isUUID().withMessage('房间ID格式无效'),
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 100 }),
  query('before').optional().isISO8601(),
  query('after').optional().isISO8601(),
  query('messageType').optional().isIn(['text', 'image', 'video', 'audio', 'file', 'location', 'system']),
  query('senderId').optional().isMongoId(),
  query('keyword').optional().trim().isLength({ max: 50 }),
  errorHandler.validateRequest,
  chatController.getRoomMessages
);

router.get('/private/:targetUserId/messages',
  param('targetUserId').isMongoId().withMessage('目标用户ID格式无效'),
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 100 }),
  query('before').optional().isISO8601(),
  query('after').optional().isISO8601(),
  errorHandler.validateRequest,
  chatController.getPrivateMessages
);

router.post('/messages/read',
  markReadValidation,
  errorHandler.validateRequest,
  chatController.markMessagesRead
);

router.delete('/messages/:messageId',
  param('messageId').isUUID().withMessage('消息ID格式无效'),
  errorHandler.validateRequest,
  chatController.deleteMessage
);

router.put('/messages/:messageId',
  editMessageValidation,
  errorHandler.validateRequest,
  chatController.editMessage
);

router.post('/messages/:messageId/forward',
  forwardMessageValidation,
  errorHandler.validateRequest,
  chatController.forwardMessage
);

// 搜索路由
router.get('/search/messages',
  searchLimit,
  query('q').trim().isLength({ min: 1, max: 100 }).withMessage('搜索关键词长度必须在1-100个字符之间'),
  query('roomIds').optional().custom((value) => {
    if (typeof value === 'string') {
      const ids = value.split(',');
      return ids.every(id => /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id));
    }
    return false;
  }).withMessage('房间ID列表格式无效'),
  query('messageType').optional().isIn(['text', 'image', 'video', 'audio', 'file', 'location']),
  query('dateFrom').optional().isISO8601(),
  query('dateTo').optional().isISO8601(),
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 50 }),
  errorHandler.validateRequest,
  chatController.searchMessages
);

router.get('/search/rooms',
  searchLimit,
  query('q').trim().isLength({ min: 1, max: 50 }).withMessage('搜索关键词长度必须在1-50个字符之间'),
  query('type').optional().isIn(['group', 'private', 'team']),
  query('isPrivate').optional().isBoolean(),
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 50 }),
  errorHandler.validateRequest,
  chatController.searchChatRooms
);

// 统计信息路由
router.get('/rooms/:roomId/stats',
  param('roomId').isUUID().withMessage('房间ID格式无效'),
  errorHandler.validateRequest,
  chatController.getChatRoomStats
);

router.get('/rooms/:roomId/messages/stats',
  param('roomId').isUUID().withMessage('房间ID格式无效'),
  query('dateFrom').optional().isISO8601(),
  query('dateTo').optional().isISO8601(),
  errorHandler.validateRequest,
  chatController.getMessageStats
);

// 私聊创建路由
router.post('/private',
  createPrivateChatValidation,
  errorHandler.validateRequest,
  chatController.createPrivateChat
);

// 连接统计路由（管理员功能）
router.get('/stats/connections',
  chatController.getConnectionStats
);

// 错误处理
router.use(errorHandler.handle);

module.exports = router;