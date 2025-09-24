const User = require('../models/User');
const wechatService = require('./wechatService');
const { generateTokens, blacklistToken } = require('../middleware/auth');
const { BusinessError } = require('../middleware/errorHandler');
const logger = require('../utils/logger');
const { redis } = require('../config/redis');

class UserService {
  /**
   * 微信小程序登录
   * @param {string} code - 微信登录code
   * @param {Object} userInfo - 用户基本信息（可选）
   * @returns {Promise<Object>} - 登录结果
   */
  async wechatLogin(code, userInfo = null) {
    try {
      // 通过code获取openid和session_key
      const { openid, sessionKey, unionid } = await wechatService.code2Session(code);

      // 查找或创建用户
      let user = await User.findOne({ openid });
      
      if (!user) {
        // 创建新用户
        const userData = {
          openid,
          unionid,
          sessionKey,
          status: 'active'
        };

        // 如果提供了用户信息，添加到用户数据中
        if (userInfo) {
          userData.nickname = userInfo.nickName;
          userData.avatar = userInfo.avatarUrl;
          userData.gender = userInfo.gender;
          userData.city = userInfo.city;
          userData.province = userInfo.province;
          userData.country = userInfo.country;
        }

        user = new User(userData);
        await user.save();
        
        logger.logUserAction(user._id, 'register', { openid, message: '用户注册' });
      } else {
        // 更新现有用户信息
        user.sessionKey = sessionKey;
        user.lastLoginAt = new Date();
        
        // 如果提供了新的用户信息，更新
        if (userInfo) {
          user.nickname = userInfo.nickName || user.nickname;
          user.avatar = userInfo.avatarUrl || user.avatar;
          user.gender = userInfo.gender || user.gender;
          user.city = userInfo.city || user.city;
          user.province = userInfo.province || user.province;
          user.country = userInfo.country || user.country;
        }
        
        await user.save();
        
        logger.logUserOperation(user._id, 'login', '用户登录', { openid });
      }

      // 生成JWT token
      const tokens = generateTokens(user._id);

      // 缓存用户登录状态
      await redis.set(
        `user_session:${user._id}`,
        JSON.stringify({
          openid: user.openid,
          loginAt: new Date().toISOString()
        }),
        7 * 24 * 60 * 60 // 7天
      );

      return {
        user: user.toJSON(),
        tokens,
        isNewUser: !user.lastLoginAt
      };
    } catch (error) {
      logger.error('微信登录失败', error);
      throw error;
    }
  }

  /**
   * 绑定手机号
   * @param {string} userId - 用户ID
   * @param {string} code - 获取手机号的code
   * @returns {Promise<Object>} - 绑定结果
   */
  async bindPhoneNumber(userId, code) {
    try {
      const user = await User.findById(userId);
      if (!user) {
        throw new BusinessError('用户不存在', 'USER_NOT_FOUND', 404);
      }

      // 获取手机号
      const phoneInfo = await wechatService.getPhoneNumber(code);
      
      // 检查手机号是否已被其他用户使用
      const existingUser = await User.findOne({ 
        phone: phoneInfo.purePhoneNumber,
        _id: { $ne: userId }
      });
      
      if (existingUser) {
        throw new BusinessError('该手机号已被其他用户使用', 'PHONE_ALREADY_USED');
      }

      // 更新用户手机号
      user.phone = phoneInfo.purePhoneNumber;
      user.countryCode = phoneInfo.countryCode;
      await user.save();

      logger.logUserOperation(userId, 'bind_phone', '绑定手机号', {
        phone: phoneInfo.purePhoneNumber
      });

      return {
        success: true,
        phone: phoneInfo.purePhoneNumber
      };
    } catch (error) {
      logger.error('绑定手机号失败', error);
      throw error;
    }
  }

  /**
   * 更新用户资料
   * @param {string} userId - 用户ID
   * @param {Object} updateData - 更新数据
   * @returns {Promise<Object>} - 更新后的用户信息
   */
  async updateProfile(userId, updateData) {
    try {
      const user = await User.findById(userId);
      if (!user) {
        throw new BusinessError('用户不存在', 'USER_NOT_FOUND', 404);
      }

      // 允许更新的字段
      const allowedFields = [
        'nickname', 'avatar', 'bio', 'birthday', 'city', 'province',
        'gameProfile.preferredPositions', 'gameProfile.playStyle', 
        'gameProfile.skillLevel', 'gameProfile.reputation', 'gameProfile.preferredModes',
        'settings.privacy', 'settings.notifications', 'settings.language'
      ];

      // 过滤和验证更新数据
      const filteredData = {};
      for (const [key, value] of Object.entries(updateData)) {
        if (allowedFields.includes(key)) {
          // 处理嵌套字段
          if (key.includes('.')) {
            const [parent, child] = key.split('.');
            if (!filteredData[parent]) {
              filteredData[parent] = {};
            }
            filteredData[parent][child] = value;
          } else {
            filteredData[key] = value;
          }
        }
      }

      // 特殊验证
      if (filteredData.gameProfile) {
        if (filteredData.gameProfile.preferredPositions) {
          const validPositions = ['PG', 'SG', 'SF', 'PF', 'C'];
          const positions = filteredData.gameProfile.preferredPositions;
          if (!Array.isArray(positions) || !positions.every(pos => validPositions.includes(pos))) {
            throw new BusinessError('无效的位置选择', 'INVALID_POSITIONS');
          }
        }

        if (filteredData.gameProfile.playStyle) {
          const validStyles = ['casual', 'competitive', 'balanced'];
          if (!validStyles.includes(filteredData.gameProfile.playStyle)) {
            throw new BusinessError('无效的游戏风格', 'INVALID_PLAY_STYLE');
          }
        }

        if (filteredData.gameProfile.skillLevel) {
          if (filteredData.gameProfile.skillLevel < 1 || filteredData.gameProfile.skillLevel > 100) {
            throw new BusinessError('技能等级必须在1-100之间', 'INVALID_SKILL_LEVEL');
          }
        }
      }

      // 内容安全检查
      if (filteredData.nickname) {
        const checkResult = await wechatService.checkContent(filteredData.nickname);
        if (!checkResult.safe) {
          throw new BusinessError('昵称包含不当内容', 'INAPPROPRIATE_CONTENT');
        }
      }

      if (filteredData.bio) {
        const checkResult = await wechatService.checkContent(filteredData.bio);
        if (!checkResult.safe) {
          throw new BusinessError('个人简介包含不当内容', 'INAPPROPRIATE_CONTENT');
        }
      }

      // 更新用户信息
      Object.assign(user, filteredData);
      await user.save();

      logger.logUserOperation(userId, 'update_profile', '更新用户资料', {
        updatedFields: Object.keys(filteredData)
      });

      return user.toJSON();
    } catch (error) {
      logger.error('更新用户资料失败', error);
      throw error;
    }
  }

  /**
   * 获取用户详细信息
   * @param {string} userId - 用户ID
   * @param {string} requestUserId - 请求用户ID（用于权限控制）
   * @returns {Promise<Object>} - 用户信息
   */
  async getUserProfile(userId, requestUserId = null) {
    try {
      const user = await User.findById(userId).select('-sessionKey -__v');
      if (!user) {
        throw new BusinessError('用户不存在', 'USER_NOT_FOUND', 404);
      }

      const userProfile = user.toJSON();

      // 根据隐私设置过滤信息
      if (requestUserId !== userId) {
        const privacy = user.settings.privacy;
        
        if (privacy.showPhone === false) {
          delete userProfile.phone;
        }
        
        if (privacy.showGameProfile === false) {
          delete userProfile.gameProfile;
        }
        
        if (privacy.showLocation === false) {
          delete userProfile.city;
          delete userProfile.province;
        }
      }

      return userProfile;
    } catch (error) {
      logger.error('获取用户资料失败', error);
      throw error;
    }
  }

  /**
   * 搜索用户
   * @param {Object} searchParams - 搜索参数
   * @param {number} page - 页码
   * @param {number} limit - 每页数量
   * @returns {Promise<Object>} - 搜索结果
   */
  async searchUsers(searchParams, page = 1, limit = 20) {
    try {
      const query = { status: 'active' };
      
      // 构建搜索条件
      if (searchParams.keyword) {
        query.$or = [
          { nickname: { $regex: searchParams.keyword, $options: 'i' } },
          { bio: { $regex: searchParams.keyword, $options: 'i' } }
        ];
      }

      if (searchParams.city) {
        query.city = searchParams.city;
      }

      if (searchParams.positions && searchParams.positions.length > 0) {
        query['gameProfile.preferredPositions'] = { $in: searchParams.positions };
      }

      if (searchParams.playStyle) {
        query['gameProfile.playStyle'] = searchParams.playStyle;
      }

      if (searchParams.skillLevel) {
        const { min, max } = searchParams.skillLevel;
        query['gameProfile.skillLevel'] = {};
        if (min) query['gameProfile.skillLevel'].$gte = min;
        if (max) query['gameProfile.skillLevel'].$lte = max;
      }

      // 只显示允许被搜索的用户
      query['settings.privacy.allowSearch'] = true;

      const skip = (page - 1) * limit;
      
      const [users, total] = await Promise.all([
        User.find(query)
          .select('nickname avatar city gameProfile.preferredPositions gameProfile.playStyle gameProfile.skillLevel gameProfile.reputation stats.matchesPlayed stats.winRate')
          .sort({ 'gameProfile.reputation': -1, createdAt: -1 })
          .skip(skip)
          .limit(limit),
        User.countDocuments(query)
      ]);

      return {
        users,
        pagination: {
          page,
          limit,
          total,
          pages: Math.ceil(total / limit)
        }
      };
    } catch (error) {
      logger.error('搜索用户失败', error);
      throw error;
    }
  }

  /**
   * 用户登出
   * @param {string} userId - 用户ID
   * @param {string} token - 访问令牌
   * @returns {Promise<boolean>} - 登出结果
   */
  async logout(userId, token) {
    try {
      // 将token加入黑名单
      await blacklistToken(token);
      
      // 清除用户会话缓存
      await redis.del(`user_session:${userId}`);
      
      logger.logUserOperation(userId, 'logout', '用户登出');
      
      return true;
    } catch (error) {
      logger.error('用户登出失败', error);
      throw error;
    }
  }

  /**
   * 删除用户账户
   * @param {string} userId - 用户ID
   * @returns {Promise<boolean>} - 删除结果
   */
  async deleteAccount(userId) {
    try {
      const user = await User.findById(userId);
      if (!user) {
        throw new BusinessError('用户不存在', 'USER_NOT_FOUND', 404);
      }

      // 软删除：更新状态为已删除
      user.status = 'deleted';
      user.deletedAt = new Date();
      await user.save();

      // 清除相关缓存
      await Promise.all([
        redis.del(`user_session:${userId}`),
        wechatService.clearSessionKey(user.openid)
      ]);

      logger.logUserOperation(userId, 'delete_account', '删除账户');

      return true;
    } catch (error) {
      logger.error('删除用户账户失败', error);
      throw error;
    }
  }

  /**
   * 更新用户统计信息
   * @param {string} userId - 用户ID
   * @param {Object} stats - 统计数据
   * @returns {Promise<boolean>} - 更新结果
   */
  async updateUserStats(userId, stats) {
    try {
      const user = await User.findById(userId);
      if (!user) {
        throw new BusinessError('用户不存在', 'USER_NOT_FOUND', 404);
      }

      // 更新统计信息
      if (stats.matchesPlayed !== undefined) {
        user.stats.matchesPlayed += stats.matchesPlayed;
      }
      
      if (stats.wins !== undefined) {
        user.stats.wins += stats.wins;
        user.stats.winRate = user.stats.matchesPlayed > 0 
          ? (user.stats.wins / user.stats.matchesPlayed * 100).toFixed(1)
          : 0;
      }

      if (stats.teamsJoined !== undefined) {
        user.stats.teamsJoined += stats.teamsJoined;
      }

      if (stats.reputation !== undefined) {
        user.gameProfile.reputation = Math.max(0, Math.min(100, 
          user.gameProfile.reputation + stats.reputation
        ));
      }

      await user.save();

      logger.logUserOperation(userId, 'update_stats', '更新用户统计', stats);

      return true;
    } catch (error) {
      logger.error('更新用户统计失败', error);
      throw error;
    }
  }

  /**
   * 获取用户活跃状态
   * @param {string} userId - 用户ID
   * @returns {Promise<Object>} - 活跃状态信息
   */
  async getUserActiveStatus(userId) {
    try {
      const user = await User.findById(userId).select('lastActiveAt status');
      if (!user) {
        throw new BusinessError('用户不存在', 'USER_NOT_FOUND', 404);
      }

      const now = new Date();
      const lastActive = user.lastActiveAt || user.createdAt;
      const diffMinutes = Math.floor((now - lastActive) / (1000 * 60));

      let status = 'offline';
      if (diffMinutes < 5) {
        status = 'online';
      } else if (diffMinutes < 30) {
        status = 'away';
      }

      return {
        status,
        lastActiveAt: lastActive,
        minutesAgo: diffMinutes
      };
    } catch (error) {
      logger.error('获取用户活跃状态失败', error);
      throw error;
    }
  }
}

module.exports = new UserService();