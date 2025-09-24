const ChatRoom = require('../models/ChatRoom');
const Message = require('../models/Message');
const mongoose = require('mongoose');
const logger = require('../utils/logger');
const redisClient = require('../config/redis');
const { v4: uuidv4 } = require('uuid');

class ChatRoomService {
  constructor() {
    this.roomCache = new Map();
  }

  /**
   * 创建聊天室
   */
  async createChatRoom(roomData) {
    try {
      const {
        name,
        description,
        type = 'group',
        creatorId,
        creatorUsername,
        members = [],
        isPrivate = false,
        maxMembers = 500,
        settings = {}
      } = roomData;

      // 生成房间ID
      const roomId = uuidv4();

      // 创建聊天室
      const chatRoom = new ChatRoom({
        roomId,
        name,
        description,
        type,
        createdBy: new mongoose.Types.ObjectId(creatorId), // 修复字段名称匹配
        isPrivate,
        maxMembers,
        settings: {
          allowInvites: settings.allowInvites !== false,
          allowMemberAdd: settings.allowMemberAdd !== false,
          allowMemberLeave: settings.allowMemberLeave !== false,
          allowMessageEdit: settings.allowMessageEdit !== false,
          allowMessageDelete: settings.allowMessageDelete !== false,
          allowFileUpload: settings.allowFileUpload !== false,
          allowVoiceMessage: settings.allowVoiceMessage !== false,
          messageRetentionDays: settings.messageRetentionDays || 0,
          ...settings
        },
        members: [
          {
            userId: new mongoose.Types.ObjectId(creatorId),
            username: creatorUsername,
            role: 'owner',
            joinedAt: new Date(),
            permissions: {
              canSendMessage: true,
              canDeleteMessage: true,
              canEditMessage: true,
              canAddMember: true,
              canRemoveMember: true,
              canManageRoom: true,
              canMuteMembers: true
            }
          }
        ],
        createdAt: new Date(),
        updatedAt: new Date()
      });

      // 添加其他成员（如果有的话）
      if (members && Array.isArray(members)) {
        for (const member of members) {
          await chatRoom.addMember(
            member.userId,
            member.username,
            member.avatar,
            'member'
          );
        }
      }

      await chatRoom.save();

      // 缓存聊天室信息
      await this.cacheChatRoom(chatRoom);

      logger.info(`聊天室创建成功: ${roomId} (${name})`);
      return chatRoom;

    } catch (error) {
      logger.error('创建聊天室失败:', error);
      throw error;
    }
  }

  /**
   * 创建私聊房间
   */
  async createPrivateRoom(userId1, username1, avatar1, userId2, username2, avatar2) {
    try {
      // 检查是否已存在私聊房间
      const existingRoom = await ChatRoom.findPrivateRoom(userId1, userId2);
      if (existingRoom) {
        return existingRoom;
      }

      const roomId = uuidv4();
      const roomName = `${username1} & ${username2}`;

      const chatRoom = new ChatRoom({
        roomId,
        name: roomName,
        type: 'private',
        creatorId: userId1,
        creatorUsername: username1,
        isPrivate: true,
        maxMembers: 2,
        members: [
          {
            userId: userId1,
            username: username1,
            avatar: avatar1,
            role: 'member',
            joinedAt: new Date(),
            permissions: {
              canSendMessage: true,
              canDeleteMessage: true,
              canEditMessage: true,
              canAddMember: false,
              canRemoveMember: false,
              canManageRoom: false,
              canMuteMembers: false
            }
          },
          {
            userId: userId2,
            username: username2,
            avatar: avatar2,
            role: 'member',
            joinedAt: new Date(),
            permissions: {
              canSendMessage: true,
              canDeleteMessage: true,
              canEditMessage: true,
              canAddMember: false,
              canRemoveMember: false,
              canManageRoom: false,
              canMuteMembers: false
            }
          }
        ],
        createdAt: new Date(),
        updatedAt: new Date()
      });

      await chatRoom.save();
      await this.cacheChatRoom(chatRoom);

      logger.info(`私聊房间创建成功: ${roomId}`);
      return chatRoom;

    } catch (error) {
      logger.error('创建私聊房间失败:', error);
      throw error;
    }
  }

  /**
   * 获取聊天室信息
   */
  async getChatRoom(roomId, userId = null) {
    try {
      // 先从缓存获取
      const cached = await this.getCachedChatRoom(roomId);
      if (cached) {
        return cached;
      }

      const chatRoom = await ChatRoom.findOne({ roomId });
      if (!chatRoom) {
        throw new Error('聊天室不存在');
      }

      // 如果指定了用户ID，检查用户是否是成员
      if (userId) {
        const isMember = chatRoom.members.some(member => 
          member.userId.toString() === userId
        );

        if (!isMember && chatRoom.isPrivate) {
          throw new Error('您没有访问该聊天室的权限');
        }
      }

      // 缓存聊天室信息
      await this.cacheChatRoom(chatRoom);

      return chatRoom;

    } catch (error) {
      logger.error('获取聊天室失败:', error);
      throw error;
    }
  }

  /**
   * 获取用户的聊天室列表
   */
  async getUserChatRooms(userId, options = {}) {
    try {
      const {
        type,
        page = 1,
        limit = 20,
        keyword
      } = options;

      // 构建查询条件
      const query = {
        'members.userId': userId
      };

      if (type) {
        query.type = type;
      }

      if (keyword) {
        query.$or = [
          { name: { $regex: keyword, $options: 'i' } },
          { description: { $regex: keyword, $options: 'i' } }
        ];
      }

      const chatRooms = await ChatRoom.find(query)
        .sort({ 'lastMessage.sentAt': -1, updatedAt: -1 })
        .limit(limit)
        .skip((page - 1) * limit)
        .lean();

      const total = await ChatRoom.countDocuments(query);

      // 为每个聊天室添加用户相关信息
      const roomsWithUserInfo = chatRooms.map(room => {
        const userMember = room.members.find(m => 
          m.userId.toString() === userId
        );

        return {
          ...room,
          userRole: userMember?.role,
          userPermissions: userMember?.permissions,
          unreadCount: userMember?.unreadCount || 0,
          lastReadAt: userMember?.lastReadAt,
          isMuted: userMember?.isMuted,
          mutedUntil: userMember?.mutedUntil
        };
      });

      return {
        chatRooms: roomsWithUserInfo,
        pagination: {
          page,
          limit,
          total,
          pages: Math.ceil(total / limit),
          hasNext: page * limit < total,
          hasPrev: page > 1
        }
      };

    } catch (error) {
      logger.error('获取用户聊天室列表失败:', error);
      throw error;
    }
  }

  /**
   * 加入聊天室
   */
  async joinChatRoom(roomId, userId, username, avatar, inviterId = null) {
    try {
      const chatRoom = await ChatRoom.findOne({ roomId });
      if (!chatRoom) {
        throw new Error('聊天室不存在');
      }

      // 检查是否已经是成员
      const existingMember = chatRoom.members.find(m => 
        m.userId.toString() === userId
      );

      if (existingMember) {
        throw new Error('您已经是该聊天室的成员');
      }

      // 检查房间是否已满
      if (chatRoom.members.length >= chatRoom.maxMembers) {
        throw new Error('聊天室人数已满');
      }

      // 检查是否需要邀请
      if (chatRoom.isPrivate && !inviterId) {
        throw new Error('该聊天室需要邀请才能加入');
      }

      // 添加成员
      await chatRoom.addMember(userId, username, avatar, 'member');

      // 创建系统消息
      await this.createSystemMessage(chatRoom._id, {
        type: 'member_joined',
        content: `${username} 加入了聊天室`,
        relatedUserId: userId,
        relatedUsername: username
      });

      // 更新缓存
      await this.updateCachedChatRoom(chatRoom);

      logger.info(`用户加入聊天室: ${username} -> ${roomId}`);
      return chatRoom;

    } catch (error) {
      logger.error('加入聊天室失败:', error);
      throw error;
    }
  }

  /**
   * 离开聊天室
   */
  async leaveChatRoom(roomId, userId, username) {
    try {
      const chatRoom = await ChatRoom.findOne({ roomId });
      if (!chatRoom) {
        throw new Error('聊天室不存在');
      }

      // 检查是否是成员
      const member = chatRoom.members.find(m => 
        m.userId.toString() === userId
      );

      if (!member) {
        throw new Error('您不是该聊天室的成员');
      }

      // 如果是房主且房间还有其他成员，需要转让房主权限
      if (member.role === 'owner' && chatRoom.members.length > 1) {
        const nextOwner = chatRoom.members.find(m => 
          m.userId.toString() !== userId && m.role === 'admin'
        ) || chatRoom.members.find(m => 
          m.userId.toString() !== userId
        );

        if (nextOwner) {
          await chatRoom.transferOwnership(userId, nextOwner.userId.toString());
        }
      }

      // 移除成员
      await chatRoom.removeMember(userId);

      // 如果是私聊或者房间没有成员了，标记为已删除
      if (chatRoom.type === 'private' || chatRoom.members.length === 0) {
        chatRoom.isDeleted = true;
        chatRoom.deletedAt = new Date();
        await chatRoom.save();
      } else {
        // 创建系统消息
        await this.createSystemMessage(chatRoom._id, {
          type: 'member_left',
          content: `${username} 离开了聊天室`,
          relatedUserId: userId,
          relatedUsername: username
        });
      }

      // 更新缓存
      await this.updateCachedChatRoom(chatRoom);

      logger.info(`用户离开聊天室: ${username} -> ${roomId}`);
      return chatRoom;

    } catch (error) {
      logger.error('离开聊天室失败:', error);
      throw error;
    }
  }

  /**
   * 更新聊天室信息
   */
  async updateChatRoom(roomId, updates, userId) {
    try {
      const chatRoom = await ChatRoom.findOne({ roomId });
      if (!chatRoom) {
        throw new Error('聊天室不存在');
      }

      // 检查权限
      const member = chatRoom.members.find(m => 
        m.userId.toString() === userId
      );

      if (!member || !member.permissions.canManageRoom) {
        throw new Error('您没有管理该聊天室的权限');
      }

      // 更新允许的字段
      const allowedUpdates = ['name', 'description', 'avatar', 'settings'];
      const updateData = {};

      for (const key of allowedUpdates) {
        if (updates[key] !== undefined) {
          updateData[key] = updates[key];
        }
      }

      updateData.updatedAt = new Date();

      Object.assign(chatRoom, updateData);
      await chatRoom.save();

      // 更新缓存
      await this.updateCachedChatRoom(chatRoom);

      logger.info(`聊天室信息更新: ${roomId}`);
      return chatRoom;

    } catch (error) {
      logger.error('更新聊天室失败:', error);
      throw error;
    }
  }

  /**
   * 删除聊天室
   */
  async deleteChatRoom(roomId, userId) {
    try {
      const chatRoom = await ChatRoom.findOne({ roomId });
      if (!chatRoom) {
        throw new Error('聊天室不存在');
      }

      // 检查权限（只有房主可以删除）
      const member = chatRoom.members.find(m => 
        m.userId.toString() === userId
      );

      if (!member || member.role !== 'owner') {
        throw new Error('只有房主可以删除聊天室');
      }

      // 软删除
      chatRoom.isDeleted = true;
      chatRoom.deletedAt = new Date();
      await chatRoom.save();

      // 删除缓存
      await this.removeCachedChatRoom(roomId);

      logger.info(`聊天室删除: ${roomId}`);
      return chatRoom;

    } catch (error) {
      logger.error('删除聊天室失败:', error);
      throw error;
    }
  }

  /**
   * 邀请用户加入聊天室
   */
  async inviteUsers(roomId, userIds, inviterId, inviterUsername) {
    try {
      const chatRoom = await ChatRoom.findOne({ roomId });
      if (!chatRoom) {
        throw new Error('聊天室不存在');
      }

      // 检查邀请者权限
      const inviter = chatRoom.members.find(m => 
        m.userId.toString() === inviterId
      );

      if (!inviter || !inviter.permissions.canAddMember) {
        throw new Error('您没有邀请用户的权限');
      }

      const results = [];

      for (const userId of userIds) {
        try {
          // 检查用户是否已经是成员
          const existingMember = chatRoom.members.find(m => 
            m.userId.toString() === userId
          );

          if (existingMember) {
            results.push({
              userId,
              success: false,
              error: '用户已经是成员'
            });
            continue;
          }

          // 这里应该调用用户服务获取用户信息
          // 暂时使用模拟数据
          const userInfo = {
            username: `user_${userId}`,
            avatar: ''
          };

          await chatRoom.addMember(userId, userInfo.username, userInfo.avatar, 'member');

          // 创建系统消息
          await this.createSystemMessage(chatRoom._id, {
            type: 'member_invited',
            content: `${inviterUsername} 邀请 ${userInfo.username} 加入了聊天室`,
            relatedUserId: userId,
            relatedUsername: userInfo.username
          });

          results.push({
            userId,
            success: true,
            username: userInfo.username
          });

        } catch (error) {
          results.push({
            userId,
            success: false,
            error: error.message
          });
        }
      }

      // 更新缓存
      await this.updateCachedChatRoom(chatRoom);

      logger.info(`邀请用户结果: ${roomId} - ${results.length} 个用户`);
      return results;

    } catch (error) {
      logger.error('邀请用户失败:', error);
      throw error;
    }
  }

  /**
   * 踢出用户
   */
  async kickUser(roomId, targetUserId, operatorId, operatorUsername) {
    try {
      const chatRoom = await ChatRoom.findOne({ roomId });
      if (!chatRoom) {
        throw new Error('聊天室不存在');
      }

      // 检查操作者权限
      const operator = chatRoom.members.find(m => 
        m.userId.toString() === operatorId
      );

      if (!operator || !operator.permissions.canRemoveMember) {
        throw new Error('您没有踢出用户的权限');
      }

      // 检查目标用户
      const targetMember = chatRoom.members.find(m => 
        m.userId.toString() === targetUserId
      );

      if (!targetMember) {
        throw new Error('用户不是该聊天室的成员');
      }

      // 不能踢出房主
      if (targetMember.role === 'owner') {
        throw new Error('不能踢出房主');
      }

      // 管理员不能踢出其他管理员（除非是房主操作）
      if (targetMember.role === 'admin' && operator.role !== 'owner') {
        throw new Error('管理员不能踢出其他管理员');
      }

      await chatRoom.removeMember(targetUserId);

      // 创建系统消息
      await this.createSystemMessage(chatRoom._id, {
        type: 'member_kicked',
        content: `${operatorUsername} 将 ${targetMember.username} 踢出了聊天室`,
        relatedUserId: targetUserId,
        relatedUsername: targetMember.username
      });

      // 更新缓存
      await this.updateCachedChatRoom(chatRoom);

      logger.info(`用户被踢出: ${targetMember.username} -> ${roomId}`);
      return chatRoom;

    } catch (error) {
      logger.error('踢出用户失败:', error);
      throw error;
    }
  }

  /**
   * 设置用户角色
   */
  async setUserRole(roomId, targetUserId, newRole, operatorId) {
    try {
      const chatRoom = await ChatRoom.findOne({ roomId });
      if (!chatRoom) {
        throw new Error('聊天室不存在');
      }

      // 检查操作者权限
      const operator = chatRoom.members.find(m => 
        m.userId.toString() === operatorId
      );

      if (!operator || operator.role !== 'owner') {
        throw new Error('只有房主可以设置用户角色');
      }

      await chatRoom.updateMemberRole(targetUserId, newRole);

      // 更新缓存
      await this.updateCachedChatRoom(chatRoom);

      logger.info(`用户角色更新: ${targetUserId} -> ${newRole} in ${roomId}`);
      return chatRoom;

    } catch (error) {
      logger.error('设置用户角色失败:', error);
      throw error;
    }
  }

  /**
   * 禁言用户
   */
  async muteUser(roomId, targetUserId, duration, operatorId, operatorUsername) {
    try {
      const chatRoom = await ChatRoom.findOne({ roomId });
      if (!chatRoom) {
        throw new Error('聊天室不存在');
      }

      // 检查操作者权限
      const operator = chatRoom.members.find(m => 
        m.userId.toString() === operatorId
      );

      if (!operator || !operator.permissions.canMuteMembers) {
        throw new Error('您没有禁言用户的权限');
      }

      const targetMember = chatRoom.members.find(m => 
        m.userId.toString() === targetUserId
      );

      if (!targetMember) {
        throw new Error('用户不是该聊天室的成员');
      }

      await chatRoom.muteMember(targetUserId, duration);

      // 创建系统消息
      const durationText = duration ? `${Math.floor(duration / 60000)}分钟` : '永久';
      await this.createSystemMessage(chatRoom._id, {
        type: 'member_muted',
        content: `${operatorUsername} 禁言了 ${targetMember.username} (${durationText})`,
        relatedUserId: targetUserId,
        relatedUsername: targetMember.username
      });

      // 更新缓存
      await this.updateCachedChatRoom(chatRoom);

      logger.info(`用户被禁言: ${targetMember.username} -> ${roomId}`);
      return chatRoom;

    } catch (error) {
      logger.error('禁言用户失败:', error);
      throw error;
    }
  }

  /**
   * 解除禁言
   */
  async unmuteUser(roomId, targetUserId, operatorId, operatorUsername) {
    try {
      const chatRoom = await ChatRoom.findOne({ roomId });
      if (!chatRoom) {
        throw new Error('聊天室不存在');
      }

      // 检查操作者权限
      const operator = chatRoom.members.find(m => 
        m.userId.toString() === operatorId
      );

      if (!operator || !operator.permissions.canMuteMembers) {
        throw new Error('您没有解除禁言的权限');
      }

      const targetMember = chatRoom.members.find(m => 
        m.userId.toString() === targetUserId
      );

      if (!targetMember) {
        throw new Error('用户不是该聊天室的成员');
      }

      await chatRoom.unmuteMember(targetUserId);

      // 创建系统消息
      await this.createSystemMessage(chatRoom._id, {
        type: 'member_unmuted',
        content: `${operatorUsername} 解除了 ${targetMember.username} 的禁言`,
        relatedUserId: targetUserId,
        relatedUsername: targetMember.username
      });

      // 更新缓存
      await this.updateCachedChatRoom(chatRoom);

      logger.info(`用户解除禁言: ${targetMember.username} -> ${roomId}`);
      return chatRoom;

    } catch (error) {
      logger.error('解除禁言失败:', error);
      throw error;
    }
  }

  /**
   * 搜索聊天室
   */
  async searchChatRooms(keyword, options = {}) {
    try {
      const {
        type,
        isPrivate,
        page = 1,
        limit = 20
      } = options;

      const query = {
        isDeleted: { $ne: true },
        $or: [
          { name: { $regex: keyword, $options: 'i' } },
          { description: { $regex: keyword, $options: 'i' } }
        ]
      };

      if (type) {
        query.type = type;
      }

      if (isPrivate !== undefined) {
        query.isPrivate = isPrivate;
      }

      const chatRooms = await ChatRoom.find(query)
        .sort({ memberCount: -1, createdAt: -1 })
        .limit(limit)
        .skip((page - 1) * limit)
        .select('roomId name description type memberCount avatar isPrivate createdAt')
        .lean();

      const total = await ChatRoom.countDocuments(query);

      return {
        chatRooms,
        pagination: {
          page,
          limit,
          total,
          pages: Math.ceil(total / limit)
        }
      };

    } catch (error) {
      logger.error('搜索聊天室失败:', error);
      throw error;
    }
  }

  /**
   * 创建系统消息
   */
  async createSystemMessage(chatRoomId, systemInfo) {
    try {
      const message = new Message({
        messageId: uuidv4(),
        chatRoomId,
        messageType: 'system',
        content: systemInfo.content,
        systemInfo,
        sentAt: new Date()
      });

      await message.save();
      return message;

    } catch (error) {
      logger.error('创建系统消息失败:', error);
      throw error;
    }
  }

  /**
   * 缓存聊天室信息
   */
  async cacheChatRoom(chatRoom) {
    try {
      const cacheKey = `chatroom:${chatRoom.roomId}`;
      await redisClient.setex(
        cacheKey,
        1800, // 30分钟
        JSON.stringify(chatRoom.toObject())
      );
    } catch (error) {
      logger.error('缓存聊天室失败:', error);
    }
  }

  /**
   * 获取缓存的聊天室
   */
  async getCachedChatRoom(roomId) {
    try {
      const cacheKey = `chatroom:${roomId}`;
      const cached = await redisClient.get(cacheKey);
      return cached ? JSON.parse(cached) : null;
    } catch (error) {
      logger.error('获取缓存聊天室失败:', error);
      return null;
    }
  }

  /**
   * 更新缓存的聊天室
   */
  async updateCachedChatRoom(chatRoom) {
    try {
      const cacheKey = `chatroom:${chatRoom.roomId}`;
      await redisClient.setex(
        cacheKey,
        1800,
        JSON.stringify(chatRoom.toObject())
      );
    } catch (error) {
      logger.error('更新缓存聊天室失败:', error);
    }
  }

  /**
   * 移除缓存的聊天室
   */
  async removeCachedChatRoom(roomId) {
    try {
      const cacheKey = `chatroom:${roomId}`;
      await redisClient.del(cacheKey);
    } catch (error) {
      logger.error('移除缓存聊天室失败:', error);
    }
  }

  /**
   * 获取聊天室统计信息
   */
  async getChatRoomStats(roomId) {
    try {
      const chatRoom = await ChatRoom.findOne({ roomId });
      if (!chatRoom) {
        throw new Error('聊天室不存在');
      }

      const stats = await Message.aggregate([
        { $match: { chatRoomId: chatRoom._id } },
        {
          $group: {
            _id: null,
            totalMessages: { $sum: 1 },
            messagesByType: {
              $push: '$messageType'
            },
            activeSenders: {
              $addToSet: '$senderId'
            },
            firstMessage: { $min: '$sentAt' },
            lastMessage: { $max: '$sentAt' }
          }
        }
      ]);

      const result = stats[0] || {
        totalMessages: 0,
        messagesByType: [],
        activeSenders: [],
        firstMessage: null,
        lastMessage: null
      };

      return {
        ...result,
        memberCount: chatRoom.memberCount,
        onlineCount: chatRoom.members.filter(m => m.isOnline).length,
        createdAt: chatRoom.createdAt
      };

    } catch (error) {
      logger.error('获取聊天室统计失败:', error);
      throw error;
    }
  }
}

module.exports = new ChatRoomService();