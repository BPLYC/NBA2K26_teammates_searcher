const userService = require('../services/userService');
const { asyncHandler, BusinessError } = require('../middleware/errorHandler');
const logger = require('../utils/logger');

/**
 * 更新用户资料
 */
const updateProfile = asyncHandler(async (req, res) => {
  const userId = req.user._id;
  const updateData = req.body;

  // 验证更新数据不为空
  if (!updateData || Object.keys(updateData).length === 0) {
    throw new BusinessError('更新数据不能为空', 'UPDATE_DATA_REQUIRED');
  }

  const updatedUser = await userService.updateProfile(userId, updateData);

  res.status(200).json({
    success: true,
    message: '用户资料更新成功',
    data: {
      user: updatedUser
    }
  });
});

/**
 * 获取用户详细信息
 */
const getUserProfile = asyncHandler(async (req, res) => {
  const { userId } = req.params;
  const requestUserId = req.user ? req.user._id.toString() : null;

  if (!userId) {
    throw new BusinessError('用户ID不能为空', 'USER_ID_REQUIRED');
  }

  const userProfile = await userService.getUserProfile(userId, requestUserId);

  res.status(200).json({
    success: true,
    message: '获取用户信息成功',
    data: {
      user: userProfile
    }
  });
});

/**
 * 搜索用户
 */
const searchUsers = asyncHandler(async (req, res) => {
  const {
    keyword,
    city,
    positions,
    playStyle,
    skillLevel,
    page = 1,
    limit = 20
  } = req.query;

  // 验证分页参数
  const pageNum = parseInt(page);
  const limitNum = parseInt(limit);

  if (pageNum < 1 || limitNum < 1 || limitNum > 50) {
    throw new BusinessError('分页参数无效', 'INVALID_PAGINATION');
  }

  // 构建搜索参数
  const searchParams = {};
  
  if (keyword) {
    searchParams.keyword = keyword.trim();
  }
  
  if (city) {
    searchParams.city = city.trim();
  }
  
  if (positions) {
    searchParams.positions = Array.isArray(positions) ? positions : positions.split(',');
  }
  
  if (playStyle) {
    searchParams.playStyle = playStyle;
  }
  
  if (skillLevel) {
    try {
      const skillRange = JSON.parse(skillLevel);
      if (skillRange.min || skillRange.max) {
        searchParams.skillLevel = skillRange;
      }
    } catch (error) {
      throw new BusinessError('技能等级参数格式错误', 'INVALID_SKILL_LEVEL_FORMAT');
    }
  }

  const result = await userService.searchUsers(searchParams, pageNum, limitNum);

  res.status(200).json({
    success: true,
    message: '搜索用户成功',
    data: result
  });
});

/**
 * 获取用户活跃状态
 */
const getUserActiveStatus = asyncHandler(async (req, res) => {
  const { userId } = req.params;

  if (!userId) {
    throw new BusinessError('用户ID不能为空', 'USER_ID_REQUIRED');
  }

  const activeStatus = await userService.getUserActiveStatus(userId);

  res.status(200).json({
    success: true,
    message: '获取用户活跃状态成功',
    data: activeStatus
  });
});

/**
 * 批量获取用户基本信息
 */
const getBatchUserInfo = asyncHandler(async (req, res) => {
  const { userIds } = req.body;

  if (!userIds || !Array.isArray(userIds) || userIds.length === 0) {
    throw new BusinessError('用户ID列表不能为空', 'USER_IDS_REQUIRED');
  }

  if (userIds.length > 50) {
    throw new BusinessError('一次最多查询50个用户', 'TOO_MANY_USER_IDS');
  }

  const User = require('../models/User');
  const users = await User.find({
    _id: { $in: userIds },
    status: 'active'
  }).select('nickname avatar city gameProfile.preferredPositions gameProfile.playStyle gameProfile.reputation');

  const userMap = {};
  users.forEach(user => {
    userMap[user._id] = user.toJSON();
  });

  res.status(200).json({
    success: true,
    message: '批量获取用户信息成功',
    data: {
      users: userMap
    }
  });
});

/**
 * 更新用户游戏设置
 */
const updateGameSettings = asyncHandler(async (req, res) => {
  const userId = req.user._id;
  const {
    preferredPositions,
    playStyle,
    skillLevel,
    preferredModes,
    availableTime
  } = req.body;

  const updateData = {};

  if (preferredPositions) {
    const validPositions = ['PG', 'SG', 'SF', 'PF', 'C'];
    if (!Array.isArray(preferredPositions) || 
        !preferredPositions.every(pos => validPositions.includes(pos))) {
      throw new BusinessError('无效的位置选择', 'INVALID_POSITIONS');
    }
    updateData['gameProfile.preferredPositions'] = preferredPositions;
  }

  if (playStyle) {
    const validStyles = ['casual', 'competitive', 'balanced'];
    if (!validStyles.includes(playStyle)) {
      throw new BusinessError('无效的游戏风格', 'INVALID_PLAY_STYLE');
    }
    updateData['gameProfile.playStyle'] = playStyle;
  }

  if (skillLevel !== undefined) {
    if (skillLevel < 1 || skillLevel > 100) {
      throw new BusinessError('技能等级必须在1-100之间', 'INVALID_SKILL_LEVEL');
    }
    updateData['gameProfile.skillLevel'] = skillLevel;
  }

  if (preferredModes) {
    const validModes = ['park', 'rec', 'proam', 'mycareer', 'playground', 'tournament'];
    if (!Array.isArray(preferredModes) || 
        !preferredModes.every(mode => validModes.includes(mode))) {
      throw new BusinessError('无效的游戏模式选择', 'INVALID_GAME_MODES');
    }
    updateData['gameProfile.preferredModes'] = preferredModes;
  }

  if (availableTime) {
    updateData['gameProfile.availableTime'] = availableTime;
  }

  const updatedUser = await userService.updateProfile(userId, updateData);

  res.status(200).json({
    success: true,
    message: '游戏设置更新成功',
    data: {
      gameProfile: updatedUser.gameProfile
    }
  });
});

/**
 * 更新用户隐私设置
 */
const updatePrivacySettings = asyncHandler(async (req, res) => {
  const userId = req.user._id;
  const {
    showPhone,
    showGameProfile,
    showLocation,
    allowSearch,
    allowTeamInvite
  } = req.body;

  const updateData = {};

  if (showPhone !== undefined) {
    updateData['settings.privacy.showPhone'] = Boolean(showPhone);
  }

  if (showGameProfile !== undefined) {
    updateData['settings.privacy.showGameProfile'] = Boolean(showGameProfile);
  }

  if (showLocation !== undefined) {
    updateData['settings.privacy.showLocation'] = Boolean(showLocation);
  }

  if (allowSearch !== undefined) {
    updateData['settings.privacy.allowSearch'] = Boolean(allowSearch);
  }

  if (allowTeamInvite !== undefined) {
    updateData['settings.privacy.allowTeamInvite'] = Boolean(allowTeamInvite);
  }

  const updatedUser = await userService.updateProfile(userId, updateData);

  res.status(200).json({
    success: true,
    message: '隐私设置更新成功',
    data: {
      privacy: updatedUser.settings.privacy
    }
  });
});

/**
 * 更新用户通知设置
 */
const updateNotificationSettings = asyncHandler(async (req, res) => {
  const userId = req.user._id;
  const {
    teamInvite,
    matchFound,
    chatMessage,
    systemNotice
  } = req.body;

  const updateData = {};

  if (teamInvite !== undefined) {
    updateData['settings.notifications.teamInvite'] = Boolean(teamInvite);
  }

  if (matchFound !== undefined) {
    updateData['settings.notifications.matchFound'] = Boolean(matchFound);
  }

  if (chatMessage !== undefined) {
    updateData['settings.notifications.chatMessage'] = Boolean(chatMessage);
  }

  if (systemNotice !== undefined) {
    updateData['settings.notifications.systemNotice'] = Boolean(systemNotice);
  }

  const updatedUser = await userService.updateProfile(userId, updateData);

  res.status(200).json({
    success: true,
    message: '通知设置更新成功',
    data: {
      notifications: updatedUser.settings.notifications
    }
  });
});

/**
 * 获取用户推荐
 */
const getRecommendedUsers = asyncHandler(async (req, res) => {
  const userId = req.user._id;
  const { limit = 10 } = req.query;

  const limitNum = parseInt(limit);
  if (limitNum < 1 || limitNum > 20) {
    throw new BusinessError('推荐数量必须在1-20之间', 'INVALID_LIMIT');
  }

  const user = req.user;
  
  // 基于用户的游戏偏好推荐相似用户
  const searchParams = {
    positions: user.gameProfile.preferredPositions,
    playStyle: user.gameProfile.playStyle,
    city: user.city
  };

  const result = await userService.searchUsers(searchParams, 1, limitNum);

  // 过滤掉自己
  const recommendedUsers = result.users.filter(u => u._id.toString() !== userId.toString());

  res.status(200).json({
    success: true,
    message: '获取推荐用户成功',
    data: {
      users: recommendedUsers.slice(0, limitNum)
    }
  });
});

/**
 * 举报用户
 */
const reportUser = asyncHandler(async (req, res) => {
  const reporterId = req.user._id;
  const { userId, reason, description } = req.body;

  if (!userId || !reason) {
    throw new BusinessError('被举报用户ID和举报原因不能为空', 'REPORT_DATA_REQUIRED');
  }

  if (userId === reporterId.toString()) {
    throw new BusinessError('不能举报自己', 'CANNOT_REPORT_SELF');
  }

  const validReasons = ['inappropriate_content', 'harassment', 'cheating', 'spam', 'other'];
  if (!validReasons.includes(reason)) {
    throw new BusinessError('无效的举报原因', 'INVALID_REPORT_REASON');
  }

  // 这里可以将举报信息存储到数据库或发送到管理系统
  // 暂时只记录日志
  logger.logUserOperation(reporterId, 'report_user', '举报用户', {
    reportedUserId: userId,
    reason,
    description
  });

  res.status(200).json({
    success: true,
    message: '举报提交成功，我们会尽快处理'
  });
});

module.exports = {
  updateProfile,
  getUserProfile,
  searchUsers,
  getUserActiveStatus,
  getBatchUserInfo,
  updateGameSettings,
  updatePrivacySettings,
  updateNotificationSettings,
  getRecommendedUsers,
  reportUser
};