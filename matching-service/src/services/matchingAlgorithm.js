const logger = require('../utils/logger');
const { BusinessError } = require('../middleware/errorHandler');

/**
 * 智能匹配算法服务
 * 基于多维度评分系统进行队友匹配
 */
class MatchingAlgorithm {
  constructor() {
    // 匹配权重配置
    this.weights = {
      skillLevel: 0.25,      // 技能水平匹配度
      gameMode: 0.20,        // 游戏模式匹配度
      position: 0.20,        // 位置匹配度
      playTime: 0.15,        // 游戏时间匹配度
      personality: 0.10,     // 性格匹配度
      region: 0.10          // 地区匹配度
    };

    // 匹配阈值
    this.thresholds = {
      excellent: 0.85,       // 优秀匹配
      good: 0.70,           // 良好匹配
      acceptable: 0.55,     // 可接受匹配
      minimum: 0.40         // 最低匹配要求
    };
  }

  /**
   * 为用户寻找最佳队伍匹配
   * @param {Object} userProfile 用户资料
   * @param {Array} availableTeams 可用队伍列表
   * @param {Object} preferences 匹配偏好
   * @returns {Array} 排序后的匹配结果
   */
  async findBestTeamMatches(userProfile, availableTeams, preferences = {}) {
    try {
      const matches = [];

      for (const team of availableTeams) {
        const score = await this.calculateTeamMatchScore(userProfile, team, preferences);
        
        if (score >= this.thresholds.minimum) {
          matches.push({
            team,
            score,
            level: this.getMatchLevel(score),
            reasons: this.getMatchReasons(userProfile, team, score)
          });
        }
      }

      // 按匹配分数排序
      matches.sort((a, b) => b.score - a.score);

      logger.info('Team matching completed', {
        userId: userProfile.userId,
        totalTeams: availableTeams.length,
        matches: matches.length,
        bestScore: matches[0]?.score || 0
      });

      return matches;
    } catch (error) {
      logger.error('Error in findBestTeamMatches', { error: error.message, userId: userProfile.userId });
      throw new BusinessError('匹配算法执行失败', 500);
    }
  }

  /**
   * 为队伍寻找最佳队员匹配
   * @param {Object} team 队伍信息
   * @param {Array} availableUsers 可用用户列表
   * @param {Object} requirements 队伍要求
   * @returns {Array} 排序后的匹配结果
   */
  async findBestPlayerMatches(team, availableUsers, requirements = {}) {
    try {
      const matches = [];

      for (const user of availableUsers) {
        const score = await this.calculatePlayerMatchScore(team, user, requirements);
        
        if (score >= this.thresholds.minimum) {
          matches.push({
            user,
            score,
            level: this.getMatchLevel(score),
            reasons: this.getPlayerMatchReasons(team, user, score)
          });
        }
      }

      // 按匹配分数排序
      matches.sort((a, b) => b.score - a.score);

      logger.info('Player matching completed', {
        teamId: team._id,
        totalUsers: availableUsers.length,
        matches: matches.length,
        bestScore: matches[0]?.score || 0
      });

      return matches;
    } catch (error) {
      logger.error('Error in findBestPlayerMatches', { error: error.message, teamId: team._id });
      throw new BusinessError('队员匹配算法执行失败', 500);
    }
  }

  /**
   * 计算用户与队伍的匹配分数
   * @param {Object} userProfile 用户资料
   * @param {Object} team 队伍信息
   * @param {Object} preferences 匹配偏好
   * @returns {number} 匹配分数 (0-1)
   */
  async calculateTeamMatchScore(userProfile, team, preferences) {
    const scores = {
      skillLevel: this.calculateSkillLevelMatch(userProfile, team),
      gameMode: this.calculateGameModeMatch(userProfile, team),
      position: this.calculatePositionMatch(userProfile, team),
      playTime: this.calculatePlayTimeMatch(userProfile, team),
      personality: this.calculatePersonalityMatch(userProfile, team),
      region: this.calculateRegionMatch(userProfile, team)
    };

    // 应用用户偏好权重调整
    const adjustedWeights = this.adjustWeights(this.weights, preferences);

    // 计算加权总分
    let totalScore = 0;
    for (const [dimension, score] of Object.entries(scores)) {
      totalScore += score * adjustedWeights[dimension];
    }

    // 应用特殊加成和惩罚
    totalScore = this.applyBonusAndPenalties(totalScore, userProfile, team);

    return Math.max(0, Math.min(1, totalScore));
  }

  /**
   * 计算队伍与队员的匹配分数
   * @param {Object} team 队伍信息
   * @param {Object} user 用户信息
   * @param {Object} requirements 队伍要求
   * @returns {number} 匹配分数 (0-1)
   */
  async calculatePlayerMatchScore(team, user, requirements) {
    const scores = {
      skillLevel: this.calculateSkillLevelMatch(user, team),
      gameMode: this.calculateGameModeMatch(user, team),
      position: this.calculatePositionMatch(user, team),
      playTime: this.calculatePlayTimeMatch(user, team),
      personality: this.calculatePersonalityMatch(user, team),
      region: this.calculateRegionMatch(user, team)
    };

    // 应用队伍要求权重调整
    const adjustedWeights = this.adjustWeights(this.weights, requirements);

    // 计算加权总分
    let totalScore = 0;
    for (const [dimension, score] of Object.entries(scores)) {
      totalScore += score * adjustedWeights[dimension];
    }

    // 应用特殊要求检查
    totalScore = this.applyTeamRequirements(totalScore, team, user, requirements);

    return Math.max(0, Math.min(1, totalScore));
  }

  /**
   * 计算技能水平匹配度
   */
  calculateSkillLevelMatch(user, team) {
    const userSkill = user.gameProfile?.skillLevel || 50;
    const teamAvgSkill = team.averageSkillLevel || 50;
    const skillDiff = Math.abs(userSkill - teamAvgSkill);
    
    // 技能差距越小，匹配度越高
    if (skillDiff <= 5) return 1.0;
    if (skillDiff <= 10) return 0.8;
    if (skillDiff <= 20) return 0.6;
    if (skillDiff <= 30) return 0.4;
    return 0.2;
  }

  /**
   * 计算游戏模式匹配度
   */
  calculateGameModeMatch(user, team) {
    const userModes = user.gameProfile?.preferredModes || [];
    const teamMode = team.gameMode;
    
    if (userModes.includes(teamMode)) return 1.0;
    
    // 检查相似模式
    const similarModes = this.getSimilarGameModes(teamMode);
    const hasSimilar = userModes.some(mode => similarModes.includes(mode));
    
    return hasSimilar ? 0.7 : 0.3;
  }

  /**
   * 计算位置匹配度
   */
  calculatePositionMatch(user, team) {
    const userPositions = user.gameProfile?.preferredPositions || [];
    const neededPositions = team.neededPositions || [];
    
    if (neededPositions.length === 0) return 0.8; // 不限位置
    
    const hasMatch = userPositions.some(pos => neededPositions.includes(pos));
    return hasMatch ? 1.0 : 0.2;
  }

  /**
   * 计算游戏时间匹配度
   */
  calculatePlayTimeMatch(user, team) {
    const userTime = user.gameProfile?.preferredPlayTime || [];
    const teamTime = team.preferredPlayTime || [];
    
    if (teamTime.length === 0) return 0.8; // 不限时间
    
    const overlap = userTime.filter(time => teamTime.includes(time));
    const overlapRatio = overlap.length / Math.max(teamTime.length, 1);
    
    return overlapRatio;
  }

  /**
   * 计算性格匹配度
   */
  calculatePersonalityMatch(user, team) {
    const userPersonality = user.gameProfile?.personality || 'balanced';
    const teamPersonality = team.preferredPersonality || [];
    
    if (teamPersonality.length === 0) return 0.8; // 不限性格
    
    if (teamPersonality.includes(userPersonality)) return 1.0;
    
    // 检查兼容性格
    const compatiblePersonalities = this.getCompatiblePersonalities(userPersonality);
    const hasCompatible = teamPersonality.some(p => compatiblePersonalities.includes(p));
    
    return hasCompatible ? 0.7 : 0.4;
  }

  /**
   * 计算地区匹配度
   */
  calculateRegionMatch(user, team) {
    const userRegion = user.profile?.region;
    const teamRegion = team.region;
    
    if (!userRegion || !teamRegion) return 0.6; // 未知地区
    
    if (userRegion === teamRegion) return 1.0;
    
    // 检查相邻地区
    const adjacentRegions = this.getAdjacentRegions(teamRegion);
    return adjacentRegions.includes(userRegion) ? 0.8 : 0.4;
  }

  /**
   * 调整权重
   */
  adjustWeights(baseWeights, preferences) {
    const adjusted = { ...baseWeights };
    
    if (preferences.prioritizeSkill) {
      adjusted.skillLevel *= 1.5;
    }
    
    if (preferences.prioritizePosition) {
      adjusted.position *= 1.3;
    }
    
    if (preferences.prioritizeTime) {
      adjusted.playTime *= 1.3;
    }
    
    // 归一化权重
    const total = Object.values(adjusted).reduce((sum, weight) => sum + weight, 0);
    for (const key in adjusted) {
      adjusted[key] /= total;
    }
    
    return adjusted;
  }

  /**
   * 应用加成和惩罚
   */
  applyBonusAndPenalties(score, user, team) {
    let adjustedScore = score;
    
    // VIP用户加成
    if (user.profile?.isVip) {
      adjustedScore += 0.05;
    }
    
    // 活跃用户加成
    if (user.stats?.isActive) {
      adjustedScore += 0.03;
    }
    
    // 新手保护
    if (user.stats?.gamesPlayed < 10) {
      adjustedScore += 0.02;
    }
    
    // 队伍满员惩罚
    if (team.currentMembers?.length >= team.maxMembers - 1) {
      adjustedScore -= 0.05;
    }
    
    return adjustedScore;
  }

  /**
   * 应用队伍要求
   */
  applyTeamRequirements(score, team, user, requirements) {
    let adjustedScore = score;
    
    // 最低技能要求
    if (requirements.minSkillLevel && user.gameProfile?.skillLevel < requirements.minSkillLevel) {
      return 0;
    }
    
    // 最高技能要求
    if (requirements.maxSkillLevel && user.gameProfile?.skillLevel > requirements.maxSkillLevel) {
      return 0;
    }
    
    // 性别要求
    if (requirements.genderPreference && user.profile?.gender !== requirements.genderPreference) {
      adjustedScore *= 0.7;
    }
    
    // 年龄要求
    if (requirements.ageRange) {
      const userAge = user.profile?.age;
      if (userAge && (userAge < requirements.ageRange.min || userAge > requirements.ageRange.max)) {
        adjustedScore *= 0.8;
      }
    }
    
    return adjustedScore;
  }

  /**
   * 获取匹配等级
   */
  getMatchLevel(score) {
    if (score >= this.thresholds.excellent) return 'excellent';
    if (score >= this.thresholds.good) return 'good';
    if (score >= this.thresholds.acceptable) return 'acceptable';
    return 'minimum';
  }

  /**
   * 获取匹配原因
   */
  getMatchReasons(user, team, score) {
    const reasons = [];
    
    if (this.calculateSkillLevelMatch(user, team) > 0.8) {
      reasons.push('技能水平相近');
    }
    
    if (this.calculateGameModeMatch(user, team) === 1.0) {
      reasons.push('游戏模式匹配');
    }
    
    if (this.calculatePositionMatch(user, team) === 1.0) {
      reasons.push('位置需求匹配');
    }
    
    if (this.calculatePlayTimeMatch(user, team) > 0.7) {
      reasons.push('游戏时间重叠');
    }
    
    if (this.calculateRegionMatch(user, team) === 1.0) {
      reasons.push('同地区用户');
    }
    
    return reasons;
  }

  /**
   * 获取队员匹配原因
   */
  getPlayerMatchReasons(team, user, score) {
    return this.getMatchReasons(user, team, score);
  }

  /**
   * 获取相似游戏模式
   */
  getSimilarGameModes(mode) {
    const modeGroups = {
      'ranked': ['casual', 'practice'],
      'casual': ['ranked', 'practice'],
      'tournament': ['ranked', 'competitive'],
      'practice': ['casual', 'training']
    };
    
    return modeGroups[mode] || [];
  }

  /**
   * 获取兼容性格
   */
  getCompatiblePersonalities(personality) {
    const compatibilityMap = {
      'aggressive': ['balanced', 'competitive'],
      'defensive': ['balanced', 'supportive'],
      'balanced': ['aggressive', 'defensive', 'competitive', 'supportive'],
      'competitive': ['aggressive', 'balanced'],
      'supportive': ['defensive', 'balanced']
    };
    
    return compatibilityMap[personality] || [];
  }

  /**
   * 获取相邻地区
   */
  getAdjacentRegions(region) {
    const adjacencyMap = {
      '北京': ['天津', '河北'],
      '上海': ['江苏', '浙江'],
      '广州': ['深圳', '东莞', '佛山'],
      '深圳': ['广州', '东莞', '香港'],
      // 可以根据实际需要扩展
    };
    
    return adjacencyMap[region] || [];
  }
}

module.exports = new MatchingAlgorithm();