const Message = require('../models/Message');
const ChatRoom = require('../models/ChatRoom');
const logger = require('../utils/logger');
const redisClient = require('../config/redis');
const { v4: uuidv4 } = require('uuid');

class MessageService {
  constructor() {
    this.messageCache = new Map(); // 消息缓存
  }

  /**
   * 创建新消息
   */
  async createMessage(messageData) {
    try {
      const {
        senderId,
        senderUsername,
        senderAvatar,
        chatRoomId,
        receiverId,
        content,
        messageType = 'text',
        replyTo,
        mediaInfo,
        locationInfo,
        systemInfo,
        inviteInfo
      } = messageData;

      // 验证聊天室
      const chatRoom = await ChatRoom.findById(chatRoomId);
      if (!chatRoom) {
        throw new Error('聊天室不存在');
      }

      // 检查发送者权限
      const senderMember = chatRoom.members.find(m => 
        m.userId.toString() === senderId
      );

      if (!senderMember) {
        throw new Error('您不是该聊天室的成员');
      }

      if (senderMember.isMuted && senderMember.mutedUntil > new Date()) {
        throw new Error('您已被禁言');
      }

      if (!senderMember.permissions.canSendMessage) {
        throw new Error('您没有发送消息的权限');
      }

      // 创建消息
      const message = new Message({
        messageId: uuidv4(),
        senderId,
        senderUsername,
        senderAvatar,
        receiverId,
        chatRoomId,
        chatRoomType: chatRoom.type,
        content,
        messageType,
        replyTo,
        mediaInfo,
        locationInfo,
        systemInfo,
        inviteInfo,
        sentAt: new Date()
      });

      await message.save();

      // 更新聊天室最后消息
      await chatRoom.updateLastMessage({
        messageId: message.messageId,
        senderId,
        senderUsername,
        content,
        messageType,
        sentAt: message.sentAt
      });

      // 缓存消息
      await this.cacheMessage(message);

      logger.info(`消息创建成功: ${message.messageId}`);
      return message;

    } catch (error) {
      logger.error('创建消息失败:', error);
      throw error;
    }
  }

  /**
   * 获取聊天室消息列表
   */
  async getRoomMessages(roomId, options = {}) {
    try {
      const {
        page = 1,
        limit = 50,
        before,
        after,
        messageType,
        senderId,
        keyword
      } = options;

      // 获取聊天室
      const chatRoom = await ChatRoom.findOne({ roomId });
      if (!chatRoom) {
        throw new Error('聊天室不存在');
      }

      // 构建查询条件
      const query = { chatRoomId: chatRoom._id };

      if (before) {
        query.sentAt = { $lt: new Date(before) };
      }

      if (after) {
        query.sentAt = { ...query.sentAt, $gt: new Date(after) };
      }

      if (messageType) {
        query.messageType = messageType;
      }

      if (senderId) {
        query.senderId = senderId;
      }

      if (keyword) {
        query.$or = [
          { content: { $regex: keyword, $options: 'i' } },
          { senderUsername: { $regex: keyword, $options: 'i' } }
        ];
      }

      // 查询消息
      const messages = await Message.find(query)
        .sort({ sentAt: -1 })
        .limit(limit)
        .skip((page - 1) * limit)
        .lean();

      // 获取总数
      const total = await Message.countDocuments(query);

      return {
        messages: messages.reverse(), // 按时间正序返回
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
      logger.error('获取消息列表失败:', error);
      throw error;
    }
  }

  /**
   * 获取用户的私聊消息
   */
  async getPrivateMessages(userId, targetUserId, options = {}) {
    try {
      const {
        page = 1,
        limit = 50,
        before,
        after
      } = options;

      // 查找私聊房间
      const chatRoom = await ChatRoom.findPrivateRoom(userId, targetUserId);
      if (!chatRoom) {
        return {
          messages: [],
          pagination: {
            page: 1,
            limit,
            total: 0,
            pages: 0,
            hasNext: false,
            hasPrev: false
          }
        };
      }

      return await this.getRoomMessages(chatRoom.roomId, options);

    } catch (error) {
      logger.error('获取私聊消息失败:', error);
      throw error;
    }
  }

  /**
   * 标记消息为已读
   */
  async markMessagesAsRead(messageIds, userId, username) {
    try {
      if (!Array.isArray(messageIds) || messageIds.length === 0) {
        return [];
      }

      const messages = await Message.find({
        messageId: { $in: messageIds }
      });

      const readPromises = messages.map(message => 
        message.markAsRead(userId, username)
      );

      await Promise.all(readPromises);

      logger.info(`用户 ${username} 标记 ${messageIds.length} 条消息为已读`);
      return messages;

    } catch (error) {
      logger.error('标记消息已读失败:', error);
      throw error;
    }
  }

  /**
   * 删除消息
   */
  async deleteMessage(messageId, userId, isAdmin = false) {
    try {
      const message = await Message.findOne({ messageId });
      if (!message) {
        throw new Error('消息不存在');
      }

      // 检查权限
      if (!isAdmin && message.senderId.toString() !== userId) {
        throw new Error('您只能删除自己的消息');
      }

      // 软删除
      await message.softDelete(userId);

      // 清除缓存
      await this.removeCachedMessage(messageId);

      logger.info(`消息删除成功: ${messageId}`);
      return message;

    } catch (error) {
      logger.error('删除消息失败:', error);
      throw error;
    }
  }

  /**
   * 编辑消息
   */
  async editMessage(messageId, newContent, userId) {
    try {
      const message = await Message.findOne({ messageId });
      if (!message) {
        throw new Error('消息不存在');
      }

      // 检查权限
      if (message.senderId.toString() !== userId) {
        throw new Error('您只能编辑自己的消息');
      }

      // 检查是否可以编辑
      const timeDiff = Date.now() - message.sentAt.getTime();
      const editTimeLimit = 15 * 60 * 1000; // 15分钟

      if (timeDiff > editTimeLimit) {
        throw new Error('消息发送超过15分钟，无法编辑');
      }

      // 编辑消息
      await message.edit(newContent);

      // 更新缓存
      await this.updateCachedMessage(message);

      logger.info(`消息编辑成功: ${messageId}`);
      return message;

    } catch (error) {
      logger.error('编辑消息失败:', error);
      throw error;
    }
  }

  /**
   * 转发消息
   */
  async forwardMessage(messageId, targetRoomIds, userId, username, avatar) {
    try {
      const originalMessage = await Message.findOne({ messageId });
      if (!originalMessage) {
        throw new Error('原消息不存在');
      }

      const forwardedMessages = [];

      for (const roomId of targetRoomIds) {
        const chatRoom = await ChatRoom.findOne({ roomId });
        if (!chatRoom) {
          logger.warn(`聊天室不存在: ${roomId}`);
          continue;
        }

        // 检查用户是否是房间成员
        const isMember = chatRoom.members.some(m => 
          m.userId.toString() === userId
        );

        if (!isMember) {
          logger.warn(`用户不是房间成员: ${userId} -> ${roomId}`);
          continue;
        }

        // 创建转发消息
        const forwardedMessage = new Message({
          messageId: uuidv4(),
          senderId: userId,
          senderUsername: username,
          senderAvatar: avatar,
          chatRoomId: chatRoom._id,
          chatRoomType: chatRoom.type,
          content: originalMessage.content,
          messageType: originalMessage.messageType,
          mediaInfo: originalMessage.mediaInfo,
          locationInfo: originalMessage.locationInfo,
          forwardInfo: {
            originalMessageId: originalMessage.messageId,
            originalSenderId: originalMessage.senderId,
            originalSenderUsername: originalMessage.senderUsername,
            forwardedAt: new Date()
          },
          sentAt: new Date()
        });

        await forwardedMessage.save();
        forwardedMessages.push(forwardedMessage);

        // 更新聊天室最后消息
        await chatRoom.updateLastMessage({
          messageId: forwardedMessage.messageId,
          senderId: userId,
          senderUsername: username,
          content: `[转发] ${originalMessage.content}`,
          messageType: 'forward',
          sentAt: forwardedMessage.sentAt
        });
      }

      logger.info(`消息转发成功: ${messageId} -> ${targetRoomIds.length} 个房间`);
      return forwardedMessages;

    } catch (error) {
      logger.error('转发消息失败:', error);
      throw error;
    }
  }

  /**
   * 添加消息反应
   */
  async addMessageReaction(messageId, userId, username, emoji) {
    try {
      const message = await Message.findOne({ messageId });
      if (!message) {
        throw new Error('消息不存在');
      }

      await message.addReaction(userId, username, emoji);

      // 更新缓存
      await this.updateCachedMessage(message);

      logger.info(`添加消息反应: ${messageId} - ${emoji}`);
      return message;

    } catch (error) {
      logger.error('添加消息反应失败:', error);
      throw error;
    }
  }

  /**
   * 移除消息反应
   */
  async removeMessageReaction(messageId, userId) {
    try {
      const message = await Message.findOne({ messageId });
      if (!message) {
        throw new Error('消息不存在');
      }

      await message.removeReaction(userId);

      // 更新缓存
      await this.updateCachedMessage(message);

      logger.info(`移除消息反应: ${messageId}`);
      return message;

    } catch (error) {
      logger.error('移除消息反应失败:', error);
      throw error;
    }
  }

  /**
   * 搜索消息
   */
  async searchMessages(query, options = {}) {
    try {
      const {
        userId,
        roomIds,
        messageType,
        dateFrom,
        dateTo,
        page = 1,
        limit = 20
      } = options;

      // 构建搜索条件
      const searchQuery = {
        $text: { $search: query }
      };

      if (roomIds && roomIds.length > 0) {
        const chatRooms = await ChatRoom.find({ 
          roomId: { $in: roomIds } 
        }).select('_id');
        
        searchQuery.chatRoomId = { 
          $in: chatRooms.map(room => room._id) 
        };
      }

      if (messageType) {
        searchQuery.messageType = messageType;
      }

      if (dateFrom || dateTo) {
        searchQuery.sentAt = {};
        if (dateFrom) searchQuery.sentAt.$gte = new Date(dateFrom);
        if (dateTo) searchQuery.sentAt.$lte = new Date(dateTo);
      }

      // 执行搜索
      const messages = await Message.find(searchQuery)
        .sort({ score: { $meta: 'textScore' }, sentAt: -1 })
        .limit(limit)
        .skip((page - 1) * limit)
        .populate('chatRoomId', 'roomId name type')
        .lean();

      const total = await Message.countDocuments(searchQuery);

      return {
        messages,
        pagination: {
          page,
          limit,
          total,
          pages: Math.ceil(total / limit)
        }
      };

    } catch (error) {
      logger.error('搜索消息失败:', error);
      throw error;
    }
  }

  /**
   * 获取消息统计
   */
  async getMessageStats(roomId, options = {}) {
    try {
      const { dateFrom, dateTo } = options;

      const chatRoom = await ChatRoom.findOne({ roomId });
      if (!chatRoom) {
        throw new Error('聊天室不存在');
      }

      const matchQuery = { chatRoomId: chatRoom._id };

      if (dateFrom || dateTo) {
        matchQuery.sentAt = {};
        if (dateFrom) matchQuery.sentAt.$gte = new Date(dateFrom);
        if (dateTo) matchQuery.sentAt.$lte = new Date(dateTo);
      }

      const stats = await Message.aggregate([
        { $match: matchQuery },
        {
          $group: {
            _id: null,
            totalMessages: { $sum: 1 },
            messagesByType: {
              $push: {
                type: '$messageType',
                count: 1
              }
            },
            messagesBySender: {
              $push: {
                senderId: '$senderId',
                senderUsername: '$senderUsername',
                count: 1
              }
            },
            avgMessageLength: { $avg: { $strLenCP: '$content' } },
            firstMessage: { $min: '$sentAt' },
            lastMessage: { $max: '$sentAt' }
          }
        }
      ]);

      return stats[0] || {
        totalMessages: 0,
        messagesByType: [],
        messagesBySender: [],
        avgMessageLength: 0,
        firstMessage: null,
        lastMessage: null
      };

    } catch (error) {
      logger.error('获取消息统计失败:', error);
      throw error;
    }
  }

  /**
   * 缓存消息
   */
  async cacheMessage(message) {
    try {
      const cacheKey = `message:${message.messageId}`;
      await redisClient.setex(
        cacheKey, 
        3600, // 1小时
        JSON.stringify(message.toObject())
      );

      // 缓存到房间最近消息列表
      const roomCacheKey = `recent_messages:${message.chatRoomId}`;
      await redisClient.lpush(roomCacheKey, JSON.stringify({
        messageId: message.messageId,
        senderId: message.senderId,
        senderUsername: message.senderUsername,
        content: message.content,
        messageType: message.messageType,
        sentAt: message.sentAt
      }));
      
      await redisClient.ltrim(roomCacheKey, 0, 99); // 保留最近100条
      await redisClient.expire(roomCacheKey, 3600);

    } catch (error) {
      logger.error('缓存消息失败:', error);
    }
  }

  /**
   * 更新缓存中的消息
   */
  async updateCachedMessage(message) {
    try {
      const cacheKey = `message:${message.messageId}`;
      await redisClient.setex(
        cacheKey,
        3600,
        JSON.stringify(message.toObject())
      );
    } catch (error) {
      logger.error('更新缓存消息失败:', error);
    }
  }

  /**
   * 移除缓存中的消息
   */
  async removeCachedMessage(messageId) {
    try {
      const cacheKey = `message:${messageId}`;
      await redisClient.del(cacheKey);
    } catch (error) {
      logger.error('移除缓存消息失败:', error);
    }
  }

  /**
   * 获取缓存的消息
   */
  async getCachedMessage(messageId) {
    try {
      const cacheKey = `message:${messageId}`;
      const cached = await redisClient.get(cacheKey);
      return cached ? JSON.parse(cached) : null;
    } catch (error) {
      logger.error('获取缓存消息失败:', error);
      return null;
    }
  }

  /**
   * 批量处理消息
   */
  async batchProcessMessages(messageIds, action, userId, options = {}) {
    try {
      const messages = await Message.find({
        messageId: { $in: messageIds }
      });

      const results = [];

      for (const message of messages) {
        try {
          let result;
          
          switch (action) {
            case 'delete':
              result = await this.deleteMessage(message.messageId, userId, options.isAdmin);
              break;
            case 'mark_read':
              result = await message.markAsRead(userId, options.username);
              break;
            default:
              throw new Error(`不支持的操作: ${action}`);
          }

          results.push({
            messageId: message.messageId,
            success: true,
            result
          });

        } catch (error) {
          results.push({
            messageId: message.messageId,
            success: false,
            error: error.message
          });
        }
      }

      return results;

    } catch (error) {
      logger.error('批量处理消息失败:', error);
      throw error;
    }
  }
}

module.exports = new MessageService();