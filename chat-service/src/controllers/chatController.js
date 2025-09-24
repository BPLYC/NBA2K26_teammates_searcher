const messageService = require('../services/messageService');
const chatRoomService = require('../services/chatRoomService');
const socketService = require('../services/socketService');
const logger = require('../utils/logger');
const { validationResult } = require('express-validator');

class ChatController {
  /**
   * 创建聊天室
   */
  async createChatRoom(req, res) {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({
          success: false,
          message: '参数验证失败',
          errors: errors.array()
        });
      }

      const {
        name,
        description,
        type = 'group',
        members = [],
        isPrivate = false,
        maxMembers = 500,
        settings = {}
      } = req.body;

      const userId = req.user.userId;
      const username = req.user.nickname || '用户' + req.user.userId.slice(-6);

      const chatRoom = await chatRoomService.createChatRoom({
        name,
        description,
        type,
        creatorId: userId,
        creatorUsername: username,
        members,
        isPrivate,
        maxMembers,
        settings
      });

      // 通知相关用户
      socketService.sendToRoom(chatRoom.roomId, 'room_created', {
        roomId: chatRoom.roomId,
        name: chatRoom.name,
        type: chatRoom.type,
        creatorId: userId,
        creatorUsername: username,
        timestamp: new Date().toISOString()
      });

      res.status(201).json({
        success: true,
        message: '聊天室创建成功',
        data: {
          roomId: chatRoom.roomId,
          name: chatRoom.name,
          description: chatRoom.description,
          type: chatRoom.type,
          memberCount: chatRoom.memberCount,
          createdAt: chatRoom.createdAt
        }
      });

    } catch (error) {
      logger.error('创建聊天室失败:', error);
      res.status(500).json({
        success: false,
        message: error.message || '创建聊天室失败'
      });
    }
  }

  /**
   * 获取聊天室信息
   */
  async getChatRoom(req, res) {
    try {
      const { roomId } = req.params;
      const userId = req.user.id;

      const chatRoom = await chatRoomService.getChatRoom(roomId, userId);

      res.json({
        success: true,
        data: chatRoom
      });

    } catch (error) {
      logger.error('获取聊天室失败:', error);
      res.status(404).json({
        success: false,
        message: error.message || '获取聊天室失败'
      });
    }
  }

  /**
   * 获取用户聊天室列表
   */
  async getUserChatRooms(req, res) {
    try {
      const userId = req.user.id;
      const {
        type,
        page = 1,
        limit = 20,
        keyword
      } = req.query;

      const result = await chatRoomService.getUserChatRooms(userId, {
        type,
        page: parseInt(page),
        limit: parseInt(limit),
        keyword
      });

      res.json({
        success: true,
        data: result.chatRooms,
        pagination: result.pagination
      });

    } catch (error) {
      logger.error('获取用户聊天室列表失败:', error);
      res.status(500).json({
        success: false,
        message: error.message || '获取聊天室列表失败'
      });
    }
  }

  /**
   * 加入聊天室
   */
  async joinChatRoom(req, res) {
    try {
      const { roomId } = req.params;
      const userId = req.user.id;
      const username = req.user.username;
      const avatar = req.user.avatar || '';

      const chatRoom = await chatRoomService.joinChatRoom(
        roomId,
        userId,
        username,
        avatar
      );

      // 通知房间其他用户
      socketService.sendToRoom(roomId, 'user_joined_room', {
        userId,
        username,
        avatar,
        roomId,
        timestamp: new Date().toISOString()
      });

      res.json({
        success: true,
        message: '加入聊天室成功',
        data: {
          roomId: chatRoom.roomId,
          memberCount: chatRoom.memberCount
        }
      });

    } catch (error) {
      logger.error('加入聊天室失败:', error);
      res.status(400).json({
        success: false,
        message: error.message || '加入聊天室失败'
      });
    }
  }

  /**
   * 离开聊天室
   */
  async leaveChatRoom(req, res) {
    try {
      const { roomId } = req.params;
      const userId = req.user.id;
      const username = req.user.username;

      const chatRoom = await chatRoomService.leaveChatRoom(
        roomId,
        userId,
        username
      );

      // 通知房间其他用户
      socketService.sendToRoom(roomId, 'user_left_room', {
        userId,
        username,
        roomId,
        timestamp: new Date().toISOString()
      });

      res.json({
        success: true,
        message: '离开聊天室成功'
      });

    } catch (error) {
      logger.error('离开聊天室失败:', error);
      res.status(400).json({
        success: false,
        message: error.message || '离开聊天室失败'
      });
    }
  }

  /**
   * 更新聊天室信息
   */
  async updateChatRoom(req, res) {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({
          success: false,
          message: '参数验证失败',
          errors: errors.array()
        });
      }

      const { roomId } = req.params;
      const userId = req.user.id;
      const updates = req.body;

      const chatRoom = await chatRoomService.updateChatRoom(
        roomId,
        updates,
        userId
      );

      // 通知房间用户
      socketService.sendToRoom(roomId, 'room_updated', {
        roomId,
        updates,
        updatedBy: req.user.username,
        timestamp: new Date().toISOString()
      });

      res.json({
        success: true,
        message: '聊天室信息更新成功',
        data: chatRoom
      });

    } catch (error) {
      logger.error('更新聊天室失败:', error);
      res.status(400).json({
        success: false,
        message: error.message || '更新聊天室失败'
      });
    }
  }

  /**
   * 删除聊天室
   */
  async deleteChatRoom(req, res) {
    try {
      const { roomId } = req.params;
      const userId = req.user.id;

      await chatRoomService.deleteChatRoom(roomId, userId);

      // 通知房间用户
      socketService.sendToRoom(roomId, 'room_deleted', {
        roomId,
        deletedBy: req.user.username,
        timestamp: new Date().toISOString()
      });

      res.json({
        success: true,
        message: '聊天室删除成功'
      });

    } catch (error) {
      logger.error('删除聊天室失败:', error);
      res.status(400).json({
        success: false,
        message: error.message || '删除聊天室失败'
      });
    }
  }

  /**
   * 邀请用户加入聊天室
   */
  async inviteUsers(req, res) {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({
          success: false,
          message: '参数验证失败',
          errors: errors.array()
        });
      }

      const { roomId } = req.params;
      const { userIds } = req.body;
      const inviterId = req.user.id;
      const inviterUsername = req.user.username;

      const results = await chatRoomService.inviteUsers(
        roomId,
        userIds,
        inviterId,
        inviterUsername
      );

      // 通知被邀请的用户
      results.forEach(result => {
        if (result.success) {
          socketService.sendToUser(result.userId, 'room_invitation', {
            roomId,
            inviterUsername,
            timestamp: new Date().toISOString()
          });
        }
      });

      res.json({
        success: true,
        message: '邀请发送完成',
        data: results
      });

    } catch (error) {
      logger.error('邀请用户失败:', error);
      res.status(400).json({
        success: false,
        message: error.message || '邀请用户失败'
      });
    }
  }

  /**
   * 踢出用户
   */
  async kickUser(req, res) {
    try {
      const { roomId, userId: targetUserId } = req.params;
      const operatorId = req.user.id;
      const operatorUsername = req.user.username;

      await chatRoomService.kickUser(
        roomId,
        targetUserId,
        operatorId,
        operatorUsername
      );

      // 通知被踢出的用户
      socketService.sendToUser(targetUserId, 'kicked_from_room', {
        roomId,
        operatorUsername,
        timestamp: new Date().toISOString()
      });

      res.json({
        success: true,
        message: '用户踢出成功'
      });

    } catch (error) {
      logger.error('踢出用户失败:', error);
      res.status(400).json({
        success: false,
        message: error.message || '踢出用户失败'
      });
    }
  }

  /**
   * 设置用户角色
   */
  async setUserRole(req, res) {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({
          success: false,
          message: '参数验证失败',
          errors: errors.array()
        });
      }

      const { roomId, userId: targetUserId } = req.params;
      const { role } = req.body;
      const operatorId = req.user.id;

      await chatRoomService.setUserRole(
        roomId,
        targetUserId,
        role,
        operatorId
      );

      // 通知相关用户
      socketService.sendToRoom(roomId, 'user_role_changed', {
        userId: targetUserId,
        newRole: role,
        operatorUsername: req.user.username,
        timestamp: new Date().toISOString()
      });

      res.json({
        success: true,
        message: '用户角色设置成功'
      });

    } catch (error) {
      logger.error('设置用户角色失败:', error);
      res.status(400).json({
        success: false,
        message: error.message || '设置用户角色失败'
      });
    }
  }

  /**
   * 禁言用户
   */
  async muteUser(req, res) {
    try {
      const { roomId, userId: targetUserId } = req.params;
      const { duration } = req.body; // 禁言时长（毫秒）
      const operatorId = req.user.id;
      const operatorUsername = req.user.username;

      await chatRoomService.muteUser(
        roomId,
        targetUserId,
        duration,
        operatorId,
        operatorUsername
      );

      // 通知被禁言的用户
      socketService.sendToUser(targetUserId, 'muted_in_room', {
        roomId,
        duration,
        operatorUsername,
        timestamp: new Date().toISOString()
      });

      res.json({
        success: true,
        message: '用户禁言成功'
      });

    } catch (error) {
      logger.error('禁言用户失败:', error);
      res.status(400).json({
        success: false,
        message: error.message || '禁言用户失败'
      });
    }
  }

  /**
   * 解除禁言
   */
  async unmuteUser(req, res) {
    try {
      const { roomId, userId: targetUserId } = req.params;
      const operatorId = req.user.id;
      const operatorUsername = req.user.username;

      await chatRoomService.unmuteUser(
        roomId,
        targetUserId,
        operatorId,
        operatorUsername
      );

      // 通知用户
      socketService.sendToUser(targetUserId, 'unmuted_in_room', {
        roomId,
        operatorUsername,
        timestamp: new Date().toISOString()
      });

      res.json({
        success: true,
        message: '解除禁言成功'
      });

    } catch (error) {
      logger.error('解除禁言失败:', error);
      res.status(400).json({
        success: false,
        message: error.message || '解除禁言失败'
      });
    }
  }

  /**
   * 发送消息
   */
  async sendMessage(req, res) {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({
          success: false,
          message: '参数验证失败',
          errors: errors.array()
        });
      }

      const { roomId } = req.params;
      const {
        content,
        messageType = 'text',
        replyTo,
        mediaInfo,
        locationInfo
      } = req.body;

      const userId = req.user.id;
      const username = req.user.username;
      const avatar = req.user.avatar || '';

      // 获取聊天室信息
      const chatRoom = await chatRoomService.getChatRoom(roomId, userId);

      const message = await messageService.createMessage({
        senderId: userId,
        senderUsername: username,
        senderAvatar: avatar,
        chatRoomId: chatRoom._id,
        receiverId: chatRoom.type === 'private' ? 
          chatRoom.members.find(m => m.userId.toString() !== userId)?.userId : null,
        content,
        messageType,
        replyTo,
        mediaInfo,
        locationInfo
      });

      // 通过WebSocket发送消息
      const messageResponse = {
        messageId: message.messageId,
        senderId: userId,
        senderUsername: username,
        senderAvatar: avatar,
        content,
        messageType,
        replyTo,
        mediaInfo,
        locationInfo,
        sentAt: message.sentAt,
        roomId
      };

      socketService.sendToRoom(roomId, 'new_message', messageResponse);

      res.status(201).json({
        success: true,
        message: '消息发送成功',
        data: {
          messageId: message.messageId,
          sentAt: message.sentAt
        }
      });

    } catch (error) {
      logger.error('发送消息失败:', error);
      res.status(400).json({
        success: false,
        message: error.message || '发送消息失败'
      });
    }
  }

  /**
   * 获取聊天室消息
   */
  async getRoomMessages(req, res) {
    try {
      const { roomId } = req.params;
      const {
        page = 1,
        limit = 50,
        before,
        after,
        messageType,
        senderId,
        keyword
      } = req.query;

      const userId = req.user.id;

      // 验证用户权限
      await chatRoomService.getChatRoom(roomId, userId);

      const result = await messageService.getRoomMessages(roomId, {
        page: parseInt(page),
        limit: parseInt(limit),
        before,
        after,
        messageType,
        senderId,
        keyword
      });

      res.json({
        success: true,
        data: result.messages,
        pagination: result.pagination
      });

    } catch (error) {
      logger.error('获取聊天室消息失败:', error);
      res.status(400).json({
        success: false,
        message: error.message || '获取消息失败'
      });
    }
  }

  /**
   * 获取私聊消息
   */
  async getPrivateMessages(req, res) {
    try {
      const { targetUserId } = req.params;
      const {
        page = 1,
        limit = 50,
        before,
        after
      } = req.query;

      const userId = req.user.id;

      const result = await messageService.getPrivateMessages(userId, targetUserId, {
        page: parseInt(page),
        limit: parseInt(limit),
        before,
        after
      });

      res.json({
        success: true,
        data: result.messages,
        pagination: result.pagination
      });

    } catch (error) {
      logger.error('获取私聊消息失败:', error);
      res.status(400).json({
        success: false,
        message: error.message || '获取私聊消息失败'
      });
    }
  }

  /**
   * 标记消息已读
   */
  async markMessagesRead(req, res) {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({
          success: false,
          message: '参数验证失败',
          errors: errors.array()
        });
      }

      const { messageIds } = req.body;
      const userId = req.user.id;
      const username = req.user.username;

      await messageService.markMessagesAsRead(messageIds, userId, username);

      res.json({
        success: true,
        message: '消息标记已读成功'
      });

    } catch (error) {
      logger.error('标记消息已读失败:', error);
      res.status(400).json({
        success: false,
        message: error.message || '标记消息已读失败'
      });
    }
  }

  /**
   * 删除消息
   */
  async deleteMessage(req, res) {
    try {
      const { messageId } = req.params;
      const userId = req.user.id;

      await messageService.deleteMessage(messageId, userId);

      res.json({
        success: true,
        message: '消息删除成功'
      });

    } catch (error) {
      logger.error('删除消息失败:', error);
      res.status(400).json({
        success: false,
        message: error.message || '删除消息失败'
      });
    }
  }

  /**
   * 编辑消息
   */
  async editMessage(req, res) {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({
          success: false,
          message: '参数验证失败',
          errors: errors.array()
        });
      }

      const { messageId } = req.params;
      const { content } = req.body;
      const userId = req.user.id;

      const message = await messageService.editMessage(messageId, content, userId);

      res.json({
        success: true,
        message: '消息编辑成功',
        data: {
          messageId: message.messageId,
          content: message.content,
          editedAt: message.editInfo.editedAt
        }
      });

    } catch (error) {
      logger.error('编辑消息失败:', error);
      res.status(400).json({
        success: false,
        message: error.message || '编辑消息失败'
      });
    }
  }

  /**
   * 转发消息
   */
  async forwardMessage(req, res) {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({
          success: false,
          message: '参数验证失败',
          errors: errors.array()
        });
      }

      const { messageId } = req.params;
      const { targetRoomIds } = req.body;
      const userId = req.user.id;
      const username = req.user.username;
      const avatar = req.user.avatar || '';

      const forwardedMessages = await messageService.forwardMessage(
        messageId,
        targetRoomIds,
        userId,
        username,
        avatar
      );

      res.json({
        success: true,
        message: '消息转发成功',
        data: {
          forwardedCount: forwardedMessages.length,
          messages: forwardedMessages.map(msg => ({
            messageId: msg.messageId,
            roomId: msg.chatRoomId
          }))
        }
      });

    } catch (error) {
      logger.error('转发消息失败:', error);
      res.status(400).json({
        success: false,
        message: error.message || '转发消息失败'
      });
    }
  }

  /**
   * 搜索消息
   */
  async searchMessages(req, res) {
    try {
      const {
        q: query,
        roomIds,
        messageType,
        dateFrom,
        dateTo,
        page = 1,
        limit = 20
      } = req.query;

      if (!query || query.trim().length === 0) {
        return res.status(400).json({
          success: false,
          message: '搜索关键词不能为空'
        });
      }

      const userId = req.user.id;

      const result = await messageService.searchMessages(query, {
        userId,
        roomIds: roomIds ? roomIds.split(',') : undefined,
        messageType,
        dateFrom,
        dateTo,
        page: parseInt(page),
        limit: parseInt(limit)
      });

      res.json({
        success: true,
        data: result.messages,
        pagination: result.pagination
      });

    } catch (error) {
      logger.error('搜索消息失败:', error);
      res.status(400).json({
        success: false,
        message: error.message || '搜索消息失败'
      });
    }
  }

  /**
   * 搜索聊天室
   */
  async searchChatRooms(req, res) {
    try {
      const {
        q: keyword,
        type,
        isPrivate,
        page = 1,
        limit = 20
      } = req.query;

      if (!keyword || keyword.trim().length === 0) {
        return res.status(400).json({
          success: false,
          message: '搜索关键词不能为空'
        });
      }

      const result = await chatRoomService.searchChatRooms(keyword, {
        type,
        isPrivate: isPrivate === 'true',
        page: parseInt(page),
        limit: parseInt(limit)
      });

      res.json({
        success: true,
        data: result.chatRooms,
        pagination: result.pagination
      });

    } catch (error) {
      logger.error('搜索聊天室失败:', error);
      res.status(400).json({
        success: false,
        message: error.message || '搜索聊天室失败'
      });
    }
  }

  /**
   * 获取聊天室统计信息
   */
  async getChatRoomStats(req, res) {
    try {
      const { roomId } = req.params;
      const userId = req.user.id;

      // 验证用户权限
      await chatRoomService.getChatRoom(roomId, userId);

      const stats = await chatRoomService.getChatRoomStats(roomId);

      res.json({
        success: true,
        data: stats
      });

    } catch (error) {
      logger.error('获取聊天室统计失败:', error);
      res.status(400).json({
        success: false,
        message: error.message || '获取统计信息失败'
      });
    }
  }

  /**
   * 获取消息统计信息
   */
  async getMessageStats(req, res) {
    try {
      const { roomId } = req.params;
      const { dateFrom, dateTo } = req.query;
      const userId = req.user.id;

      // 验证用户权限
      await chatRoomService.getChatRoom(roomId, userId);

      const stats = await messageService.getMessageStats(roomId, {
        dateFrom,
        dateTo
      });

      res.json({
        success: true,
        data: stats
      });

    } catch (error) {
      logger.error('获取消息统计失败:', error);
      res.status(400).json({
        success: false,
        message: error.message || '获取消息统计失败'
      });
    }
  }

  /**
   * 创建私聊
   */
  async createPrivateChat(req, res) {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({
          success: false,
          message: '参数验证失败',
          errors: errors.array()
        });
      }

      const { targetUserId } = req.body;
      const userId = req.user.id;
      const username = req.user.username;
      const avatar = req.user.avatar || '';

      if (userId === targetUserId) {
        return res.status(400).json({
          success: false,
          message: '不能与自己创建私聊'
        });
      }

      // 这里应该调用用户服务获取目标用户信息
      // 暂时使用模拟数据
      const targetUserInfo = {
        username: `user_${targetUserId}`,
        avatar: ''
      };

      const chatRoom = await chatRoomService.createPrivateRoom(
        userId,
        username,
        avatar,
        targetUserId,
        targetUserInfo.username,
        targetUserInfo.avatar
      );

      res.status(201).json({
        success: true,
        message: '私聊创建成功',
        data: {
          roomId: chatRoom.roomId,
          name: chatRoom.name,
          type: chatRoom.type,
          createdAt: chatRoom.createdAt
        }
      });

    } catch (error) {
      logger.error('创建私聊失败:', error);
      res.status(400).json({
        success: false,
        message: error.message || '创建私聊失败'
      });
    }
  }

  /**
   * 获取连接统计
   */
  async getConnectionStats(req, res) {
    try {
      const stats = socketService.getConnectionStats();

      res.json({
        success: true,
        data: stats
      });

    } catch (error) {
      logger.error('获取连接统计失败:', error);
      res.status(500).json({
        success: false,
        message: '获取连接统计失败'
      });
    }
  }
}

module.exports = new ChatController();