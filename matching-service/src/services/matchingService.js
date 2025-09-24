const Team = require('../models/Team');
const MatchRequest = require('../models/MatchRequest');
const matchingAlgorithm = require('./matchingAlgorithm');
const redisClient = require('../config/redis');
const logger = require('../utils/logger');
const { BusinessError } = require('../middleware/errorHandler');

/**
 * 匹配服务
 * 处理队伍创建、匹配请求、自动匹配等核心业务逻辑
 */
class MatchingService {
  constructor() {
    this.matchingQueue = 'matching_queue';
    this.activeMatches = 'active_matches';
    this.matchingInterval = 30000; // 30秒执行一次自动匹配
    this.isProcessing = false;
  }

  /**
   * 创建队伍
   * @param {string} captainId 队长ID
   * @param {Object} teamData 队伍数据
   * @returns {Object} 创建的队伍
   */
  async createTeam(captainId, teamData) {
    try {
      // 检查用户是否已经是其他队伍的队长
      const existingTeam = await Team.findOne({
        'captain.userId': captainId,
        status: { $in: ['recruiting', 'full'] }
      });

      if (existingTeam) {
        throw new BusinessError('您已经是一个队伍的队长，无法创建新队伍', 400);
      }

      // 生成唯一的teamId
      const teamId = `team_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

      // 创建队伍
      const team = new Team({
        teamId,
        title: teamData.title,
        description: teamData.description,
        gameMode: teamData.gameMode,
        teamType: teamData.teamType,
        captain: {
          userId: captainId,
          nickname: teamData.captainNickname || '队长',
          avatar: teamData.captainAvatar || ''
        },
        currentMembers: [{
          userId: captainId,
          nickname: teamData.captainNickname || '队长',
          avatar: teamData.captainAvatar || '',
          position: teamData.captainPosition || 'ANY',
          joinedAt: new Date()
        }],
        neededPositions: teamData.neededPositions || [],
        requirements: teamData.requirements || {
          playStyle: 'balanced',
          skillLevel: { min: 1, max: 100 },
          reputation: { min: 0, max: 100 }
        },
        status: 'recruiting',
        createdAt: new Date()
      });

      await team.save();

      // 添加到匹配队列
      await this.addTeamToMatchingQueue(team._id);

      logger.info('Team created successfully', {
        teamId: team._id,
        captainId,
        gameMode: team.gameMode
      });

      return team;
    } catch (error) {
      logger.error('Error creating team', { error: error.message, captainId });
      throw error;
    }
  }

  /**
   * 加入队伍
   * @param {string} teamId 队伍ID
   * @param {string} userId 用户ID
   * @param {Object} userProfile 用户资料
   * @returns {Object} 更新后的队伍
   */
  async joinTeam(teamId, userId, userProfile) {
    try {
      const team = await Team.findById(teamId);
      if (!team) {
        throw new BusinessError('队伍不存在', 404);
      }

      if (team.status !== 'recruiting') {
        throw new BusinessError('队伍当前不接受新成员', 400);
      }

      if (team.currentMembers.includes(userId)) {
        throw new BusinessError('您已经是该队伍成员', 400);
      }

      if (team.currentMembers.length >= team.maxMembers) {
        throw new BusinessError('队伍已满员', 400);
      }

      // 检查用户是否符合队伍要求
      const isEligible = await this.checkUserEligibility(team, userProfile);
      if (!isEligible.eligible) {
        throw new BusinessError(`不符合队伍要求: ${isEligible.reason}`, 400);
      }

      // 添加用户到队伍
      team.currentMembers.push(userId);
      
      // 更新队伍状态
      if (team.currentMembers.length === team.maxMembers) {
        team.status = 'full';
        await this.removeTeamFromMatchingQueue(teamId);
      }

      await team.save();

      logger.info('User joined team successfully', {
        teamId,
        userId,
        currentMembers: team.currentMembers.length
      });

      return team;
    } catch (error) {
      logger.error('Error joining team', { error: error.message, teamId, userId });
      throw error;
    }
  }

  /**
   * 离开队伍
   * @param {string} teamId 队伍ID
   * @param {string} userId 用户ID
   * @returns {Object} 更新后的队伍或null（如果队伍被解散）
   */
  async leaveTeam(teamId, userId) {
    try {
      const team = await Team.findById(teamId);
      if (!team) {
        throw new BusinessError('队伍不存在', 404);
      }

      if (!team.currentMembers.includes(userId)) {
        throw new BusinessError('您不是该队伍成员', 400);
      }

      // 如果是队长离开，解散队伍
      if (team.captainId === userId) {
        await this.disbandTeam(teamId);
        return null;
      }

      // 移除用户
      team.currentMembers = team.currentMembers.filter(id => id !== userId);
      
      // 更新队伍状态
      if (team.status === 'full') {
        team.status = 'recruiting';
        await this.addTeamToMatchingQueue(teamId);
      }

      await team.save();

      logger.info('User left team successfully', {
        teamId,
        userId,
        remainingMembers: team.currentMembers.length
      });

      return team;
    } catch (error) {
      logger.error('Error leaving team', { error: error.message, teamId, userId });
      throw error;
    }
  }

  /**
   * 解散队伍
   * @param {string} teamId 队伍ID
   */
  async disbandTeam(teamId) {
    try {
      const team = await Team.findById(teamId);
      if (!team) {
        throw new BusinessError('队伍不存在', 404);
      }

      // 更新队伍状态
      team.status = 'disbanded';
      team.disbandedAt = new Date();
      await team.save();

      // 从匹配队列中移除
      await this.removeTeamFromMatchingQueue(teamId);

      logger.info('Team disbanded successfully', { teamId });
    } catch (error) {
      logger.error('Error disbanding team', { error: error.message, teamId });
      throw error;
    }
  }

  /**
   * 创建匹配请求
   * @param {string} userId 用户ID
   * @param {Object} preferences 匹配偏好
   * @returns {Object} 匹配请求
   */
  async createMatchRequest(userId, preferences) {
    try {
      // 检查是否已有活跃的匹配请求
      const existingRequest = await MatchRequest.findOne({
        userId,
        status: 'active'
      });

      if (existingRequest) {
        throw new BusinessError('您已有活跃的匹配请求', 400);
      }

      // 创建匹配请求
      const matchRequest = new MatchRequest({
        userId,
        ...preferences,
        status: 'active',
        createdAt: new Date()
      });

      await matchRequest.save();

      // 添加到匹配队列
      await this.addUserToMatchingQueue(userId);

      logger.info('Match request created successfully', {
        requestId: matchRequest._id,
        userId
      });

      return matchRequest;
    } catch (error) {
      logger.error('Error creating match request', { error: error.message, userId });
      throw error;
    }
  }

  /**
   * 取消匹配请求
   * @param {string} userId 用户ID
   */
  async cancelMatchRequest(userId) {
    try {
      const matchRequest = await MatchRequest.findOne({
        userId,
        status: 'active'
      });

      if (!matchRequest) {
        throw new BusinessError('没有找到活跃的匹配请求', 404);
      }

      matchRequest.status = 'cancelled';
      matchRequest.cancelledAt = new Date();
      await matchRequest.save();

      // 从匹配队列中移除
      await this.removeUserFromMatchingQueue(userId);

      logger.info('Match request cancelled successfully', { userId });
    } catch (error) {
      logger.error('Error cancelling match request', { error: error.message, userId });
      throw error;
    }
  }

  /**
   * 获取推荐队伍
   * @param {string} userId 用户ID
   * @param {Object} userProfile 用户资料
   * @param {Object} preferences 匹配偏好
   * @param {number} limit 返回数量限制
   * @returns {Array} 推荐队伍列表
   */
  async getRecommendedTeams(userId, userProfile, preferences = {}, limit = 10) {
    try {
      // 获取可用队伍
      const availableTeams = await Team.find({
        status: 'recruiting',
        currentMembers: { $ne: userId }, // 排除用户已加入的队伍
        'currentMembers.length': { $lt: '$maxMembers' }
      }).limit(50); // 限制查询数量以提高性能

      if (availableTeams.length === 0) {
        return [];
      }

      // 使用匹配算法计算推荐
      const matches = await matchingAlgorithm.findBestTeamMatches(
        userProfile,
        availableTeams,
        preferences
      );

      // 返回前N个推荐
      return matches.slice(0, limit);
    } catch (error) {
      logger.error('Error getting recommended teams', { error: error.message, userId });
      throw error;
    }
  }

  /**
   * 获取推荐队员
   * @param {string} teamId 队伍ID
   * @param {Object} requirements 队伍要求
   * @param {number} limit 返回数量限制
   * @returns {Array} 推荐队员列表
   */
  async getRecommendedPlayers(teamId, requirements = {}, limit = 10) {
    try {
      const team = await Team.findById(teamId);
      if (!team) {
        throw new BusinessError('队伍不存在', 404);
      }

      // 获取活跃的匹配请求用户
      const activeRequests = await MatchRequest.find({
        status: 'active',
        userId: { $nin: team.currentMembers } // 排除已在队伍中的用户
      }).populate('userId').limit(50);

      if (activeRequests.length === 0) {
        return [];
      }

      const availableUsers = activeRequests.map(req => req.userId);

      // 使用匹配算法计算推荐
      const matches = await matchingAlgorithm.findBestPlayerMatches(
        team,
        availableUsers,
        requirements
      );

      // 返回前N个推荐
      return matches.slice(0, limit);
    } catch (error) {
      logger.error('Error getting recommended players', { error: error.message, teamId });
      throw error;
    }
  }

  /**
   * 执行自动匹配
   */
  async performAutoMatching() {
    if (this.isProcessing) {
      logger.info('Auto matching already in progress, skipping');
      return;
    }

    this.isProcessing = true;
    
    try {
      logger.info('Starting auto matching process');

      // 获取等待匹配的用户
      const activeRequests = await MatchRequest.find({
        status: 'active',
        createdAt: { $lte: new Date(Date.now() - 60000) } // 至少等待1分钟
      }).populate('userId');

      // 获取招募中的队伍
      const recruitingTeams = await Team.find({
        status: 'recruiting',
        'currentMembers.length': { $lt: '$maxMembers' }
      });

      let matchCount = 0;

      for (const request of activeRequests) {
        try {
          const userProfile = request.userId;
          const preferences = {
            gameMode: request.gameMode,
            preferredPositions: request.preferredPositions,
            skillLevelRange: request.skillLevelRange,
            prioritizeSkill: request.prioritizeSkill,
            prioritizePosition: request.prioritizePosition,
            prioritizeTime: request.prioritizeTime
          };

          // 寻找最佳匹配队伍
          const matches = await matchingAlgorithm.findBestTeamMatches(
            userProfile,
            recruitingTeams,
            preferences
          );

          if (matches.length > 0 && matches[0].score >= 0.7) {
            const bestMatch = matches[0];
            
            // 尝试自动加入队伍
            await this.joinTeam(bestMatch.team._id, request.userId._id, userProfile);
            
            // 更新匹配请求状态
            request.status = 'matched';
            request.matchedTeamId = bestMatch.team._id;
            request.matchedAt = new Date();
            request.matchScore = bestMatch.score;
            await request.save();

            matchCount++;
            
            logger.info('Auto match successful', {
              userId: request.userId._id,
              teamId: bestMatch.team._id,
              score: bestMatch.score
            });
          }
        } catch (error) {
          logger.error('Error in auto matching for user', {
            error: error.message,
            userId: request.userId._id
          });
        }
      }

      logger.info('Auto matching process completed', {
        processedRequests: activeRequests.length,
        successfulMatches: matchCount
      });

    } catch (error) {
      logger.error('Error in auto matching process', { error: error.message });
    } finally {
      this.isProcessing = false;
    }
  }

  /**
   * 启动自动匹配定时器
   */
  startAutoMatching() {
    logger.info('Starting auto matching timer', { interval: this.matchingInterval });
    
    setInterval(() => {
      this.performAutoMatching();
    }, this.matchingInterval);

    // 立即执行一次
    setTimeout(() => {
      this.performAutoMatching();
    }, 5000);
  }

  /**
   * 检查用户是否符合队伍要求
   * @param {Object} team 队伍信息
   * @param {Object} userProfile 用户资料
   * @returns {Object} 检查结果
   */
  async checkUserEligibility(team, userProfile) {
    // 技能水平要求
    if (team.requirements?.minSkillLevel && 
        userProfile.gameProfile?.skillLevel < team.requirements.minSkillLevel) {
      return { eligible: false, reason: '技能水平不符合要求' };
    }

    if (team.requirements?.maxSkillLevel && 
        userProfile.gameProfile?.skillLevel > team.requirements.maxSkillLevel) {
      return { eligible: false, reason: '技能水平超出要求范围' };
    }

    // 位置要求
    if (team.neededPositions?.length > 0) {
      const userPositions = userProfile.gameProfile?.preferredPositions || [];
      const hasRequiredPosition = team.neededPositions.some(pos => 
        userPositions.includes(pos)
      );
      
      if (!hasRequiredPosition) {
        return { eligible: false, reason: '位置不匹配' };
      }
    }

    // 游戏模式要求
    const userModes = userProfile.gameProfile?.preferredModes || [];
    if (!userModes.includes(team.gameMode)) {
      return { eligible: false, reason: '游戏模式不匹配' };
    }

    return { eligible: true };
  }

  /**
   * 添加队伍到匹配队列
   */
  async addTeamToMatchingQueue(teamId) {
    try {
      await redisClient.sadd(this.matchingQueue, `team:${teamId}`);
    } catch (error) {
      logger.error('Error adding team to matching queue', { error: error.message, teamId });
    }
  }

  /**
   * 从匹配队列移除队伍
   */
  async removeTeamFromMatchingQueue(teamId) {
    try {
      await redisClient.srem(this.matchingQueue, `team:${teamId}`);
    } catch (error) {
      logger.error('Error removing team from matching queue', { error: error.message, teamId });
    }
  }

  /**
   * 添加用户到匹配队列
   */
  async addUserToMatchingQueue(userId) {
    try {
      await redisClient.sadd(this.matchingQueue, `user:${userId}`);
    } catch (error) {
      logger.error('Error adding user to matching queue', { error: error.message, userId });
    }
  }

  /**
   * 从匹配队列移除用户
   */
  async removeUserFromMatchingQueue(userId) {
    try {
      await redisClient.srem(this.matchingQueue, `user:${userId}`);
    } catch (error) {
      logger.error('Error removing user from matching queue', { error: error.message, userId });
    }
  }

  /**
   * 获取匹配统计信息
   */
  async getMatchingStats() {
    try {
      const stats = {
        activeTeams: await Team.countDocuments({ status: 'recruiting' }),
        fullTeams: await Team.countDocuments({ status: 'full' }),
        activeRequests: await MatchRequest.countDocuments({ status: 'active' }),
        totalMatches: await MatchRequest.countDocuments({ status: 'matched' }),
        queueSize: await redisClient.scard(this.matchingQueue)
      };

      return stats;
    } catch (error) {
      logger.error('Error getting matching stats', { error: error.message });
      throw error;
    }
  }
}

module.exports = new MatchingService();