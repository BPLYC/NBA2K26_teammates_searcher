const matchingService = require('../services/matchingService');
const { asyncHandler, MatchingError, ValidationError, NotFoundError } = require('../middleware/errorHandler');
const logger = require('../utils/logger');

/**
 * 创建匹配请求
 */
const createMatchRequest = asyncHandler(async (req, res) => {
  const userId = req.user.id;
  const preferences = req.body;

  logger.userAction('create_match_request', userId, { preferences });

  const matchRequest = await matchingService.createMatchRequest(userId, preferences);

  res.status(201).json({
    success: true,
    message: '匹配请求创建成功',
    data: {
      matchRequest
    }
  });
});

/**
 * 取消匹配请求
 */
const cancelMatchRequest = asyncHandler(async (req, res) => {
  const userId = req.user.id;

  logger.userAction('cancel_match_request', userId);

  await matchingService.cancelMatchRequest(userId);

  res.json({
    success: true,
    message: '匹配请求已取消'
  });
});

/**
 * 获取当前匹配请求状态
 */
const getMatchRequestStatus = asyncHandler(async (req, res) => {
  const userId = req.user.id;

  const MatchRequest = require('../models/MatchRequest');
  const matchRequest = await MatchRequest.findOne({
    userId,
    status: { $in: ['active', 'matched'] }
  }).populate('matchedTeamId', 'name gameMode currentMembers maxMembers');

  if (!matchRequest) {
    return res.json({
      success: true,
      data: {
        hasActiveRequest: false,
        matchRequest: null
      }
    });
  }

  res.json({
    success: true,
    data: {
      hasActiveRequest: true,
      matchRequest
    }
  });
});

/**
 * 获取匹配历史
 */
const getMatchHistory = asyncHandler(async (req, res) => {
  const userId = req.user.id;
  const { page = 1, limit = 10 } = req.query;

  const MatchRequest = require('../models/MatchRequest');
  
  const matchHistory = await MatchRequest.find({
    userId,
    status: { $in: ['matched', 'cancelled', 'expired'] }
  })
    .populate('matchedTeamId', 'name gameMode captainId')
    .sort({ createdAt: -1 })
    .limit(limit * 1)
    .skip((page - 1) * limit);

  const total = await MatchRequest.countDocuments({
    userId,
    status: { $in: ['matched', 'cancelled', 'expired'] }
  });

  res.json({
    success: true,
    data: {
      matchHistory,
      pagination: {
        current: page,
        total: Math.ceil(total / limit),
        count: matchHistory.length,
        totalCount: total
      }
    }
  });
});

/**
 * 获取推荐队员（队长使用）
 */
const getRecommendedPlayers = asyncHandler(async (req, res) => {
  const { teamId } = req.params;
  const { limit = 10 } = req.query;

  // 验证用户是否为队长
  const Team = require('../models/Team');
  const team = await Team.findById(teamId);

  if (!team) {
    throw new NotFoundError('队伍');
  }

  if (team.captainId !== req.user.id) {
    throw new MatchingError('只有队长可以查看推荐队员', 403);
  }

  const requirements = {
    minSkillLevel: req.query.minSkill ? parseInt(req.query.minSkill) : undefined,
    maxSkillLevel: req.query.maxSkill ? parseInt(req.query.maxSkill) : undefined,
    preferredPositions: req.query.positions ? req.query.positions.split(',') : undefined,
    genderPreference: req.query.gender,
    ageRange: req.query.ageMin && req.query.ageMax ? {
      min: parseInt(req.query.ageMin),
      max: parseInt(req.query.ageMax)
    } : undefined
  };

  const recommendations = await matchingService.getRecommendedPlayers(
    teamId,
    requirements,
    parseInt(limit)
  );

  res.json({
    success: true,
    data: {
      recommendations
    }
  });
});

/**
 * 邀请用户加入队伍
 */
const invitePlayer = asyncHandler(async (req, res) => {
  const { teamId } = req.params;
  const { userId: invitedUserId, message } = req.body;
  const captainId = req.user.id;

  // 验证队伍和权限
  const Team = require('../models/Team');
  const team = await Team.findById(teamId);

  if (!team) {
    throw new NotFoundError('队伍');
  }

  if (team.captainId !== captainId) {
    throw new MatchingError('只有队长可以邀请队员', 403);
  }

  if (team.currentMembers.includes(invitedUserId)) {
    throw new MatchingError('该用户已经是队伍成员', 400);
  }

  if (team.currentMembers.length >= team.maxMembers) {
    throw new MatchingError('队伍已满员', 400);
  }

  // 检查是否已经邀请过
  const existingInvite = team.invitations.find(
    inv => inv.userId === invitedUserId && inv.status === 'pending'
  );

  if (existingInvite) {
    throw new MatchingError('已经邀请过该用户', 400);
  }

  // 添加邀请
  team.invitations.push({
    userId: invitedUserId,
    invitedBy: captainId,
    message: message || '',
    status: 'pending',
    createdAt: new Date()
  });

  await team.save();

  logger.userAction('invite_player', captainId, { teamId, invitedUserId });

  res.json({
    success: true,
    message: '邀请已发送',
    data: {
      team
    }
  });
});

/**
 * 响应队伍邀请
 */
const respondToInvitation = asyncHandler(async (req, res) => {
  const { teamId } = req.params;
  const { action } = req.body; // 'accept' or 'decline'
  const userId = req.user.id;

  if (!['accept', 'decline'].includes(action)) {
    throw new ValidationError('无效的操作类型');
  }

  const Team = require('../models/Team');
  const team = await Team.findById(teamId);

  if (!team) {
    throw new NotFoundError('队伍');
  }

  // 查找邀请
  const invitation = team.invitations.find(
    inv => inv.userId === userId && inv.status === 'pending'
  );

  if (!invitation) {
    throw new MatchingError('未找到待处理的邀请', 404);
  }

  // 更新邀请状态
  invitation.status = action === 'accept' ? 'accepted' : 'declined';
  invitation.respondedAt = new Date();

  if (action === 'accept') {
    // 检查队伍是否还有空位
    if (team.currentMembers.length >= team.maxMembers) {
      throw new MatchingError('队伍已满员', 400);
    }

    // 加入队伍
    team.currentMembers.push(userId);
    
    // 更新队伍状态
    if (team.currentMembers.length === team.maxMembers) {
      team.status = 'full';
      await matchingService.removeTeamFromMatchingQueue(teamId);
    }
  }

  await team.save();

  logger.userAction('respond_to_invitation', userId, { teamId, action });

  res.json({
    success: true,
    message: action === 'accept' ? '已接受邀请并加入队伍' : '已拒绝邀请',
    data: {
      team: action === 'accept' ? team : null
    }
  });
});

/**
 * 申请加入队伍
 */
const applyToTeam = asyncHandler(async (req, res) => {
  const { teamId } = req.params;
  const { message } = req.body;
  const userId = req.user.id;

  const Team = require('../models/Team');
  const team = await Team.findById(teamId);

  if (!team) {
    throw new NotFoundError('队伍');
  }

  if (team.status !== 'recruiting') {
    throw new MatchingError('队伍当前不接受申请', 400);
  }

  if (team.currentMembers.includes(userId)) {
    throw new MatchingError('您已经是队伍成员', 400);
  }

  if (team.currentMembers.length >= team.maxMembers) {
    throw new MatchingError('队伍已满员', 400);
  }

  // 检查是否已经申请过
  const existingApplication = team.applications.find(
    app => app.userId === userId && app.status === 'pending'
  );

  if (existingApplication) {
    throw new MatchingError('您已经申请过该队伍', 400);
  }

  // 添加申请
  team.applications.push({
    userId,
    message: message || '',
    status: 'pending',
    createdAt: new Date()
  });

  await team.save();

  logger.userAction('apply_to_team', userId, { teamId });

  res.json({
    success: true,
    message: '申请已提交，等待队长审核'
  });
});

/**
 * 处理加入申请（队长使用）
 */
const handleApplication = asyncHandler(async (req, res) => {
  const { teamId, applicationId } = req.params;
  const { action } = req.body; // 'approve' or 'reject'
  const captainId = req.user.id;

  if (!['approve', 'reject'].includes(action)) {
    throw new ValidationError('无效的操作类型');
  }

  const Team = require('../models/Team');
  const team = await Team.findById(teamId);

  if (!team) {
    throw new NotFoundError('队伍');
  }

  if (team.captainId !== captainId) {
    throw new MatchingError('只有队长可以处理申请', 403);
  }

  // 查找申请
  const application = team.applications.id(applicationId);

  if (!application) {
    throw new NotFoundError('申请');
  }

  if (application.status !== 'pending') {
    throw new MatchingError('该申请已被处理', 400);
  }

  // 更新申请状态
  application.status = action === 'approve' ? 'approved' : 'rejected';
  application.processedAt = new Date();
  application.processedBy = captainId;

  if (action === 'approve') {
    // 检查队伍是否还有空位
    if (team.currentMembers.length >= team.maxMembers) {
      throw new MatchingError('队伍已满员', 400);
    }

    // 加入队伍
    team.currentMembers.push(application.userId);
    
    // 更新队伍状态
    if (team.currentMembers.length === team.maxMembers) {
      team.status = 'full';
      await matchingService.removeTeamFromMatchingQueue(teamId);
    }
  }

  await team.save();

  logger.userAction('handle_application', captainId, { teamId, applicationId, action });

  res.json({
    success: true,
    message: action === 'approve' ? '申请已通过' : '申请已拒绝',
    data: {
      team
    }
  });
});

/**
 * 获取匹配统计信息
 */
const getMatchingStats = asyncHandler(async (req, res) => {
  const stats = await matchingService.getMatchingStats();

  res.json({
    success: true,
    data: {
      stats
    }
  });
});

/**
 * 手动触发匹配（管理员功能）
 */
const triggerMatching = asyncHandler(async (req, res) => {
  // 这里应该检查管理员权限
  if (!req.user.isAdmin) {
    throw new MatchingError('权限不足', 403);
  }

  logger.userAction('trigger_matching', req.user.id);

  // 异步执行匹配
  matchingService.performAutoMatching().catch(error => {
    logger.error('Manual matching trigger failed', { error: error.message });
  });

  res.json({
    success: true,
    message: '匹配已触发'
  });
});

/**
 * 获取用户的匹配请求列表
 */
const getUserMatchRequests = asyncHandler(async (req, res) => {
  const userId = req.user.id;
  const { page = 1, limit = 10, status } = req.query;

  const MatchRequest = require('../models/MatchRequest');
  
  const query = { userId };
  if (status) {
    query.status = status;
  }

  const matchRequests = await MatchRequest.find(query)
    .sort({ createdAt: -1 })
    .limit(limit * 1)
    .skip((page - 1) * limit)
    .populate('userId', 'username avatar')
    .exec();

  const total = await MatchRequest.countDocuments(query);

  res.json({
    success: true,
    data: {
      matchRequests,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / limit)
      }
    }
  });
});

/**
 * 获取用户收到的邀请列表
 */
const getUserInvitations = asyncHandler(async (req, res) => {
  const userId = req.user.id;
  const { page = 1, limit = 10, status } = req.query;

  const Invitation = require('../models/Invitation');
  
  const query = { invitedUserId: userId };
  if (status) {
    query.status = status;
  }

  const invitations = await Invitation.find(query)
    .sort({ createdAt: -1 })
    .limit(limit * 1)
    .skip((page - 1) * limit)
    .populate('inviterUserId', 'username avatar')
    .populate('teamId', 'name description')
    .exec();

  const total = await Invitation.countDocuments(query);

  res.json({
    success: true,
    data: {
      invitations,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / limit)
      }
    }
  });
});

/**
 * 获取用户发出的申请列表
 */
const getUserApplications = asyncHandler(async (req, res) => {
  const userId = req.user.id;
  const { page = 1, limit = 10, status } = req.query;

  const Application = require('../models/Application');
  
  const query = { applicantUserId: userId };
  if (status) {
    query.status = status;
  }

  const applications = await Application.find(query)
    .sort({ createdAt: -1 })
    .limit(limit * 1)
    .skip((page - 1) * limit)
    .populate('teamId', 'name description')
    .exec();

  const total = await Application.countDocuments(query);

  res.json({
    success: true,
    data: {
      applications,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / limit)
      }
    }
  });
});

module.exports = {
  createMatchRequest,
  cancelMatchRequest,
  getMatchRequestStatus,
  getMatchHistory,
  getRecommendedPlayers,
  invitePlayer,
  respondToInvitation,
  applyToTeam,
  handleApplication,
  getMatchingStats,
  triggerMatching,
  getUserMatchRequests,
  getUserInvitations,
  getUserApplications
};