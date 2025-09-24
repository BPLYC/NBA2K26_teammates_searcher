const matchingService = require('../services/matchingService');
const { asyncHandler, TeamError, ValidationError, NotFoundError } = require('../middleware/errorHandler');
const logger = require('../utils/logger');

/**
 * 创建队伍
 */
const createTeam = asyncHandler(async (req, res) => {
  const captainId = req.user.id;
  const teamData = req.body;

  logger.userAction('create_team', captainId, { teamData });

  const team = await matchingService.createTeam(captainId, teamData);

  res.status(201).json({
    success: true,
    message: '队伍创建成功',
    data: {
      team
    }
  });
});

/**
 * 获取队伍详情
 */
const getTeamDetails = asyncHandler(async (req, res) => {
  const { teamId } = req.params;

  const Team = require('../models/Team');
  const team = await Team.findById(teamId)
    .populate('currentMembers', 'profile.nickname profile.avatar gameProfile.skillLevel')
    .populate('captainId', 'profile.nickname profile.avatar');

  if (!team) {
    throw new NotFoundError('队伍');
  }

  res.json({
    success: true,
    data: {
      team
    }
  });
});

/**
 * 更新队伍信息
 */
const updateTeam = asyncHandler(async (req, res) => {
  const { teamId } = req.params;
  const userId = req.user.id;
  const updateData = req.body;

  const Team = require('../models/Team');
  const team = await Team.findById(teamId);

  if (!team) {
    throw new NotFoundError('队伍');
  }

  if (team.captainId !== userId) {
    throw new TeamError('只有队长可以修改队伍信息', 403);
  }

  // 更新允许的字段
  const allowedFields = [
    'name', 'description', 'gameMode', 'maxMembers', 'neededPositions',
    'requirements', 'preferredPlayTime', 'preferredPersonality', 'tags'
  ];

  allowedFields.forEach(field => {
    if (updateData[field] !== undefined) {
      team[field] = updateData[field];
    }
  });

  team.updatedAt = new Date();
  await team.save();

  logger.userAction('update_team', userId, { teamId, updateData });

  res.json({
    success: true,
    message: '队伍信息更新成功',
    data: {
      team
    }
  });
});

/**
 * 加入队伍
 */
const joinTeam = asyncHandler(async (req, res) => {
  const { teamId } = req.params;
  const userId = req.user.id;
  const userProfile = req.user;

  logger.userAction('join_team', userId, { teamId });

  const team = await matchingService.joinTeam(teamId, userId, userProfile);

  res.json({
    success: true,
    message: '成功加入队伍',
    data: {
      team
    }
  });
});

/**
 * 离开队伍
 */
const leaveTeam = asyncHandler(async (req, res) => {
  const { teamId } = req.params;
  const userId = req.user.id;

  logger.userAction('leave_team', userId, { teamId });

  const team = await matchingService.leaveTeam(teamId, userId);

  res.json({
    success: true,
    message: team ? '成功离开队伍' : '队伍已解散',
    data: {
      team
    }
  });
});

/**
 * 解散队伍
 */
const disbandTeam = asyncHandler(async (req, res) => {
  const { teamId } = req.params;
  const userId = req.user.id;

  const Team = require('../models/Team');
  const team = await Team.findById(teamId);

  if (!team) {
    throw new NotFoundError('队伍');
  }

  if (team.captainId !== userId) {
    throw new TeamError('只有队长可以解散队伍', 403);
  }

  await matchingService.disbandTeam(teamId);

  logger.userAction('disband_team', userId, { teamId });

  res.json({
    success: true,
    message: '队伍已解散'
  });
});

/**
 * 踢出队员
 */
const kickMember = asyncHandler(async (req, res) => {
  const { teamId, memberId } = req.params;
  const userId = req.user.id;

  const Team = require('../models/Team');
  const team = await Team.findById(teamId);

  if (!team) {
    throw new NotFoundError('队伍');
  }

  if (team.captainId !== userId) {
    throw new TeamError('只有队长可以踢出队员', 403);
  }

  if (!team.currentMembers.includes(memberId)) {
    throw new TeamError('该用户不是队伍成员', 400);
  }

  if (memberId === userId) {
    throw new TeamError('队长不能踢出自己，请使用解散队伍功能', 400);
  }

  // 移除队员
  team.currentMembers = team.currentMembers.filter(id => id !== memberId);
  
  // 更新队伍状态
  if (team.status === 'full') {
    team.status = 'recruiting';
    await matchingService.addTeamToMatchingQueue(teamId);
  }

  await team.save();

  logger.userAction('kick_member', userId, { teamId, memberId });

  res.json({
    success: true,
    message: '队员已被踢出',
    data: {
      team
    }
  });
});

/**
 * 转让队长
 */
const transferCaptain = asyncHandler(async (req, res) => {
  const { teamId } = req.params;
  const { newCaptainId } = req.body;
  const userId = req.user.id;

  const Team = require('../models/Team');
  const team = await Team.findById(teamId);

  if (!team) {
    throw new NotFoundError('队伍');
  }

  if (team.captainId !== userId) {
    throw new TeamError('只有队长可以转让队长职位', 403);
  }

  if (!team.currentMembers.includes(newCaptainId)) {
    throw new TeamError('新队长必须是队伍成员', 400);
  }

  if (newCaptainId === userId) {
    throw new TeamError('不能转让给自己', 400);
  }

  team.captainId = newCaptainId;
  team.updatedAt = new Date();
  await team.save();

  logger.userAction('transfer_captain', userId, { teamId, newCaptainId });

  res.json({
    success: true,
    message: '队长职位转让成功',
    data: {
      team
    }
  });
});

/**
 * 获取用户的队伍列表
 */
const getUserTeams = asyncHandler(async (req, res) => {
  const userId = req.user.id;
  const { status = 'all', page = 1, limit = 10 } = req.query;

  const Team = require('../models/Team');
  
  let query = {
    currentMembers: userId
  };

  if (status !== 'all') {
    query.status = status;
  }

  const teams = await Team.find(query)
    .populate('captainId', 'profile.nickname profile.avatar')
    .populate('currentMembers', 'profile.nickname profile.avatar gameProfile.skillLevel')
    .sort({ createdAt: -1 })
    .limit(limit * 1)
    .skip((page - 1) * limit);

  const total = await Team.countDocuments(query);

  res.json({
    success: true,
    data: {
      teams,
      pagination: {
        current: page,
        total: Math.ceil(total / limit),
        count: teams.length,
        totalCount: total
      }
    }
  });
});

/**
 * 搜索队伍
 */
const searchTeams = asyncHandler(async (req, res) => {
  const {
    gameMode,
    skillLevelMin,
    skillLevelMax,
    region,
    keyword,
    page = 1,
    limit = 10
  } = req.query;

  const Team = require('../models/Team');
  
  let query = {
    status: 'recruiting',
    'currentMembers.length': { $lt: '$maxMembers' }
  };

  // 游戏模式筛选
  if (gameMode) {
    query.gameMode = gameMode;
  }

  // 技能水平筛选
  if (skillLevelMin || skillLevelMax) {
    query.averageSkillLevel = {};
    if (skillLevelMin) query.averageSkillLevel.$gte = parseInt(skillLevelMin);
    if (skillLevelMax) query.averageSkillLevel.$lte = parseInt(skillLevelMax);
  }

  // 地区筛选
  if (region) {
    query.region = region;
  }

  // 关键词搜索
  if (keyword) {
    query.$or = [
      { name: { $regex: keyword, $options: 'i' } },
      { description: { $regex: keyword, $options: 'i' } },
      { tags: { $in: [new RegExp(keyword, 'i')] } }
    ];
  }

  const teams = await Team.find(query)
    .populate('captainId', 'profile.nickname profile.avatar')
    .populate('currentMembers', 'profile.nickname profile.avatar gameProfile.skillLevel')
    .sort({ createdAt: -1 })
    .limit(limit * 1)
    .skip((page - 1) * limit);

  const total = await Team.countDocuments(query);

  res.json({
    success: true,
    data: {
      teams,
      pagination: {
        current: page,
        total: Math.ceil(total / limit),
        count: teams.length,
        totalCount: total
      }
    }
  });
});

/**
 * 获取推荐队伍
 */
const getRecommendedTeams = asyncHandler(async (req, res) => {
  const userId = req.user.id;
  const userProfile = req.user;
  const { limit = 10 } = req.query;

  const preferences = {
    gameMode: req.query.gameMode,
    preferredPositions: req.query.positions ? req.query.positions.split(',') : undefined,
    skillLevelRange: req.query.skillRange ? req.query.skillRange.split(',').map(Number) : undefined,
    prioritizeSkill: req.query.prioritizeSkill === 'true',
    prioritizePosition: req.query.prioritizePosition === 'true',
    prioritizeTime: req.query.prioritizeTime === 'true'
  };

  const recommendations = await matchingService.getRecommendedTeams(
    userId,
    userProfile,
    preferences,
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
 * 获取队伍统计信息
 */
const getTeamStats = asyncHandler(async (req, res) => {
  const { teamId } = req.params;

  const Team = require('../models/Team');
  const team = await Team.findById(teamId);

  if (!team) {
    throw new NotFoundError('队伍');
  }

  // 计算队伍统计信息
  const stats = {
    memberCount: team.currentMembers.length,
    maxMembers: team.maxMembers,
    averageSkillLevel: team.averageSkillLevel,
    createdDays: Math.floor((new Date() - team.createdAt) / (1000 * 60 * 60 * 24)),
    gamesPlayed: team.stats?.gamesPlayed || 0,
    winRate: team.stats?.winRate || 0,
    totalPlayTime: team.stats?.totalPlayTime || 0
  };

  res.json({
    success: true,
    data: {
      stats
    }
  });
});

module.exports = {
  createTeam,
  getTeamDetails,
  updateTeam,
  joinTeam,
  leaveTeam,
  disbandTeam,
  kickMember,
  transferCaptain,
  getUserTeams,
  searchTeams,
  getRecommendedTeams,
  getTeamStats
};