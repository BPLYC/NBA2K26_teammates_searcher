const userService = require('../services/userService');
const wechatService = require('../services/wechatService');
const { generateTokens, verifyRefreshToken } = require('../middleware/auth');
const { asyncHandler, BusinessError } = require('../middleware/errorHandler');
const logger = require('../utils/logger');

/**
 * 微信小程序登录
 */
const wechatLogin = asyncHandler(async (req, res) => {
  const { code, userInfo } = req.body;

  if (!code) {
    throw new BusinessError('登录code不能为空', 'CODE_REQUIRED');
  }

  // 验证用户信息格式（如果提供）
  if (userInfo) {
    const requiredFields = ['nickName', 'avatarUrl'];
    for (const field of requiredFields) {
      if (!userInfo[field]) {
        throw new BusinessError(`用户信息缺少必要字段: ${field}`, 'INVALID_USER_INFO');
      }
    }
  }

  const result = await userService.wechatLogin(code, userInfo);

  res.status(200).json({
    success: true,
    message: result.isNewUser ? '注册成功' : '登录成功',
    data: {
      user: result.user,
      accessToken: result.tokens.accessToken,
      refreshToken: result.tokens.refreshToken,
      isNewUser: result.isNewUser
    }
  });
});

/**
 * 刷新访问令牌
 */
const refreshToken = asyncHandler(async (req, res) => {
  const { refreshToken } = req.body;

  if (!refreshToken) {
    throw new BusinessError('刷新令牌不能为空', 'REFRESH_TOKEN_REQUIRED');
  }

  try {
    // 验证刷新令牌
    const decoded = verifyRefreshToken(refreshToken);
    
    // 检查用户是否存在且状态正常
    const User = require('../models/User');
    const user = await User.findById(decoded.userId);
    
    if (!user || user.status !== 'active') {
      throw new BusinessError('用户不存在或已被禁用', 'USER_INVALID');
    }

    // 生成新的访问令牌
    const tokens = generateTokens(user._id);

    logger.logUserOperation(user._id, 'refresh_token', '刷新访问令牌');

    res.status(200).json({
      success: true,
      message: '令牌刷新成功',
      data: {
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken
      }
    });
  } catch (error) {
    if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
      throw new BusinessError('刷新令牌无效或已过期', 'INVALID_REFRESH_TOKEN', 401);
    }
    throw error;
  }
});

/**
 * 绑定手机号
 */
const bindPhone = asyncHandler(async (req, res) => {
  const { code } = req.body;
  const userId = req.user._id;

  if (!code) {
    throw new BusinessError('获取手机号code不能为空', 'CODE_REQUIRED');
  }

  const result = await userService.bindPhoneNumber(userId, code);

  res.status(200).json({
    success: true,
    message: '手机号绑定成功',
    data: result
  });
});

/**
 * 用户登出
 */
const logout = asyncHandler(async (req, res) => {
  const userId = req.user._id;
  const token = req.token;

  await userService.logout(userId, token);

  res.status(200).json({
    success: true,
    message: '登出成功'
  });
});

/**
 * 获取当前用户信息
 */
const getCurrentUser = asyncHandler(async (req, res) => {
  const user = req.user;

  res.status(200).json({
    success: true,
    message: '获取用户信息成功',
    data: {
      user: user.toJSON()
    }
  });
});

/**
 * 检查登录状态
 */
const checkLoginStatus = asyncHandler(async (req, res) => {
  const user = req.user;
  
  if (!user) {
    return res.status(401).json({
      success: false,
      message: '未登录',
      code: 'NOT_LOGGED_IN'
    });
  }

  // 获取用户活跃状态
  const activeStatus = await userService.getUserActiveStatus(user._id);

  res.status(200).json({
    success: true,
    message: '已登录',
    data: {
      userId: user._id,
      nickname: user.nickname,
      avatar: user.avatar,
      activeStatus
    }
  });
});

/**
 * 验证微信小程序数据
 */
const verifyWechatData = asyncHandler(async (req, res) => {
  const { encryptedData, iv } = req.body;
  const userId = req.user._id;

  if (!encryptedData || !iv) {
    throw new BusinessError('加密数据和初始向量不能为空', 'ENCRYPTED_DATA_REQUIRED');
  }

  // 获取用户的session_key
  const sessionKey = await wechatService.getSessionKey(req.user.openid);
  if (!sessionKey) {
    throw new BusinessError('会话密钥已过期，请重新登录', 'SESSION_KEY_EXPIRED', 401);
  }

  // 解密数据
  const decryptedData = wechatService.decryptData(encryptedData, iv, sessionKey);

  logger.logUserOperation(userId, 'verify_wechat_data', '验证微信数据');

  res.status(200).json({
    success: true,
    message: '数据验证成功',
    data: decryptedData
  });
});

/**
 * 删除账户
 */
const deleteAccount = asyncHandler(async (req, res) => {
  const userId = req.user._id;
  const { confirmPassword } = req.body;

  // 这里可以添加额外的确认逻辑
  // 比如要求用户输入特定的确认文本

  await userService.deleteAccount(userId);

  res.status(200).json({
    success: true,
    message: '账户删除成功'
  });
});

/**
 * 获取用户统计信息
 */
const getUserStats = asyncHandler(async (req, res) => {
  const user = req.user;

  const stats = {
    basic: {
      userId: user._id,
      nickname: user.nickname,
      avatar: user.avatar,
      joinDate: user.createdAt,
      lastActiveAt: user.lastActiveAt
    },
    game: {
      reputation: user.gameProfile.reputation,
      skillLevel: user.gameProfile.skillLevel,
      preferredPositions: user.gameProfile.preferredPositions,
      playStyle: user.gameProfile.playStyle
    },
    activity: {
      matchesPlayed: user.stats.matchesPlayed,
      wins: user.stats.wins,
      winRate: user.stats.winRate,
      teamsJoined: user.stats.teamsJoined
    }
  };

  res.status(200).json({
    success: true,
    message: '获取用户统计成功',
    data: stats
  });
});

/**
 * 更新用户设备信息
 */
const updateDeviceInfo = asyncHandler(async (req, res) => {
  const { deviceInfo } = req.body;
  const userId = req.user._id;

  if (!deviceInfo) {
    throw new BusinessError('设备信息不能为空', 'DEVICE_INFO_REQUIRED');
  }

  const User = require('../models/User');
  await User.findByIdAndUpdate(userId, {
    'deviceInfo.platform': deviceInfo.platform,
    'deviceInfo.version': deviceInfo.version,
    'deviceInfo.model': deviceInfo.model,
    lastActiveAt: new Date()
  });

  logger.logUserOperation(userId, 'update_device_info', '更新设备信息', deviceInfo);

  res.status(200).json({
    success: true,
    message: '设备信息更新成功'
  });
});

module.exports = {
  wechatLogin,
  refreshToken,
  bindPhone,
  logout,
  getCurrentUser,
  checkLoginStatus,
  verifyWechatData,
  deleteAccount,
  getUserStats,
  updateDeviceInfo
};