const express = require('express');
const rateLimit = require('express-rate-limit');
const authController = require('../controllers/authController');
const { authenticateToken, optionalAuth } = require('../middleware/auth');
const { body, validationResult } = require('express-validator');
const { BusinessError } = require('../middleware/errorHandler');

const router = express.Router();

// 登录限流：每15分钟最多10次登录尝试
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15分钟
  max: 10,
  message: {
    error: '登录尝试过于频繁，请稍后再试',
    code: 'LOGIN_RATE_LIMIT_EXCEEDED'
  },
  standardHeaders: true,
  legacyHeaders: false
});

// 刷新令牌限流：每小时最多20次
const refreshLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1小时
  max: 20,
  message: {
    error: '刷新令牌请求过于频繁，请稍后再试',
    code: 'REFRESH_RATE_LIMIT_EXCEEDED'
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
 * @route   POST /api/auth/wechat-login
 * @desc    微信小程序登录
 * @access  Public
 */
router.post('/wechat-login', 
  loginLimiter,
  [
    body('code')
      .notEmpty()
      .withMessage('登录code不能为空')
      .isLength({ min: 10 })
      .withMessage('登录code格式无效'),
    body('userInfo.nickName')
      .optional()
      .isLength({ min: 1, max: 50 })
      .withMessage('昵称长度必须在1-50字符之间'),
    body('userInfo.avatarUrl')
      .optional()
      .isURL()
      .withMessage('头像URL格式无效')
  ],
  validateRequest,
  authController.wechatLogin
);

/**
 * @route   POST /api/auth/refresh-token
 * @desc    刷新访问令牌
 * @access  Public
 */
router.post('/refresh-token',
  refreshLimiter,
  [
    body('refreshToken')
      .notEmpty()
      .withMessage('刷新令牌不能为空')
  ],
  validateRequest,
  authController.refreshToken
);

/**
 * @route   POST /api/auth/bind-phone
 * @desc    绑定手机号
 * @access  Private
 */
router.post('/bind-phone',
  authenticateToken,
  [
    body('code')
      .notEmpty()
      .withMessage('获取手机号code不能为空')
  ],
  validateRequest,
  authController.bindPhone
);

/**
 * @route   POST /api/auth/logout
 * @desc    用户登出
 * @access  Private
 */
router.post('/logout',
  authenticateToken,
  authController.logout
);

/**
 * @route   GET /api/auth/me
 * @desc    获取当前用户信息
 * @access  Private
 */
router.get('/me',
  authenticateToken,
  authController.getCurrentUser
);

/**
 * @route   GET /api/auth/status
 * @desc    检查登录状态
 * @access  Public (可选认证)
 */
router.get('/status',
  optionalAuth,
  authController.checkLoginStatus
);

/**
 * @route   POST /api/auth/verify-wechat-data
 * @desc    验证微信小程序数据
 * @access  Private
 */
router.post('/verify-wechat-data',
  authenticateToken,
  [
    body('encryptedData')
      .notEmpty()
      .withMessage('加密数据不能为空'),
    body('iv')
      .notEmpty()
      .withMessage('初始向量不能为空')
  ],
  validateRequest,
  authController.verifyWechatData
);

/**
 * @route   DELETE /api/auth/account
 * @desc    删除账户
 * @access  Private
 */
router.delete('/account',
  authenticateToken,
  authController.deleteAccount
);

/**
 * @route   GET /api/auth/stats
 * @desc    获取用户统计信息
 * @access  Private
 */
router.get('/stats',
  authenticateToken,
  authController.getUserStats
);

/**
 * @route   PUT /api/auth/device-info
 * @desc    更新用户设备信息
 * @access  Private
 */
router.put('/device-info',
  authenticateToken,
  [
    body('deviceInfo.platform')
      .optional()
      .isIn(['ios', 'android', 'devtools'])
      .withMessage('设备平台无效'),
    body('deviceInfo.version')
      .optional()
      .isLength({ min: 1, max: 20 })
      .withMessage('设备版本格式无效'),
    body('deviceInfo.model')
      .optional()
      .isLength({ min: 1, max: 50 })
      .withMessage('设备型号格式无效')
  ],
  validateRequest,
  authController.updateDeviceInfo
);

module.exports = router;