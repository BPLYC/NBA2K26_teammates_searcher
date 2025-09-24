const socketIo = require('socket.io');
const jwt = require('jsonwebtoken');
const Message = require('../models/Message');
const ChatRoom = require('../models/ChatRoom');
const logger = require('../utils/logger');
const redisClient = require('../config/redis');

class SocketService {
  constructor() {
    this.io = null;
    this.connectedUsers = new Map(); // userId -> socketId
    this.userSockets = new Map(); // socketId -> userInfo
    this.roomUsers = new Map(); // roomId -> Set of userIds
  }

  initialize(server) {
    this.io = socketIo(server, {
      cors: {
        origin: process.env.CORS_ORIGIN?.split(',') || ["http://localhost:3000"],
        methods: ["GET", "POST"],
        credentials: true
      },
      transports: ['websocket', 'polling'],
      pingTimeout: 60000,
      pingInterval: 25000
    });

    // 认证中间件
    this.io.use(async (socket, next) => {
      try {
        const token = socket.handshake.auth.token || socket.handshake.headers.authorization?.replace('Bearer ', '');
        
        if (!token) {
          return next(new Error('未提供认证令牌'));
        }

        // 验证JWT令牌
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        
        // 这里应该从用户服务获取用户信息，暂时模拟
        const userInfo = {
          id: decoded.userId || '507f1f77bcf86cd799439011',
          username: decoded.username || 'testuser',
          avatar: decoded.avatar || '',
          isOnline: true
        };

        socket.userId = userInfo.id;
        socket.userInfo = userInfo;
        
        next();
      } catch (error) {
        logger.error('Socket认证失败:', error);
        next(new Error('认证失败'));
      }
    });

    // 连接处理
    this.io.on('connection', (socket) => {
      this.handleConnection(socket);
    });

    logger.info('Socket服务初始化完成');
    return this;
  }

  handleConnection(socket) {
    const userId = socket.userId;
    const userInfo = socket.userInfo;

    logger.info(`用户连接: ${userInfo.username} (${userId})`);

    // 记录用户连接
    this.connectedUsers.set(userId, socket.id);
    this.userSockets.set(socket.id, userInfo);

    // 加入用户个人房间（用于私聊）
    socket.join(`user_${userId}`);

    // 通知用户上线
    this.broadcastUserStatus(userId, true);

    // 注册事件处理器
    this.registerEventHandlers(socket);

    // 发送连接成功消息
    socket.emit('connected', {
      success: true,
      message: '连接成功',
      userInfo,
      timestamp: new Date().toISOString()
    });

    // 断开连接处理
    socket.on('disconnect', (reason) => {
      this.handleDisconnection(socket, reason);
    });
  }

  registerEventHandlers(socket) {
    const userId = socket.userId;

    // 加入聊天室
    socket.on('join_room', async (data) => {
      try {
        await this.handleJoinRoom(socket, data);
      } catch (error) {
        logger.error('加入房间失败:', error);
        socket.emit('error', {
          type: 'join_room_error',
          message: error.message
        });
      }
    });

    // 离开聊天室
    socket.on('leave_room', async (data) => {
      try {
        await this.handleLeaveRoom(socket, data);
      } catch (error) {
        logger.error('离开房间失败:', error);
        socket.emit('error', {
          type: 'leave_room_error',
          message: error.message
        });
      }
    });

    // 发送消息
    socket.on('send_message', async (data) => {
      try {
        await this.handleSendMessage(socket, data);
      } catch (error) {
        logger.error('发送消息失败:', error);
        socket.emit('error', {
          type: 'send_message_error',
          message: error.message
        });
      }
    });

    // 标记消息已读
    socket.on('mark_read', async (data) => {
      try {
        await this.handleMarkRead(socket, data);
      } catch (error) {
        logger.error('标记已读失败:', error);
        socket.emit('error', {
          type: 'mark_read_error',
          message: error.message
        });
      }
    });

    // 正在输入
    socket.on('typing', (data) => {
      this.handleTyping(socket, data);
    });

    // 停止输入
    socket.on('stop_typing', (data) => {
      this.handleStopTyping(socket, data);
    });

    // 消息反应
    socket.on('message_reaction', async (data) => {
      try {
        await this.handleMessageReaction(socket, data);
      } catch (error) {
        logger.error('消息反应失败:', error);
        socket.emit('error', {
          type: 'reaction_error',
          message: error.message
        });
      }
    });

    // 获取在线用户
    socket.on('get_online_users', (data) => {
      this.handleGetOnlineUsers(socket, data);
    });

    // 心跳检测
    socket.on('ping', () => {
      socket.emit('pong', { timestamp: Date.now() });
    });
  }

  async handleJoinRoom(socket, data) {
    const { roomId } = data;
    const userId = socket.userId;
    const userInfo = socket.userInfo;

    // 验证聊天室
    const chatRoom = await ChatRoom.findOne({ roomId });
    if (!chatRoom) {
      throw new Error('聊天室不存在');
    }

    // 检查用户是否是房间成员
    const isMember = chatRoom.members.some(member => 
      member.userId.toString() === userId
    );

    if (!isMember) {
      throw new Error('您不是该聊天室的成员');
    }

    // 加入Socket房间
    socket.join(roomId);

    // 更新房间用户列表
    if (!this.roomUsers.has(roomId)) {
      this.roomUsers.set(roomId, new Set());
    }
    this.roomUsers.get(roomId).add(userId);

    // 更新用户在线状态
    await chatRoom.updateMemberOnlineStatus(userId, true);

    // 通知房间其他用户
    socket.to(roomId).emit('user_joined', {
      userId,
      username: userInfo.username,
      avatar: userInfo.avatar,
      timestamp: new Date().toISOString()
    });

    // 发送房间信息给用户
    socket.emit('room_joined', {
      roomId,
      roomInfo: {
        name: chatRoom.name,
        type: chatRoom.type,
        memberCount: chatRoom.memberCount,
        onlineCount: this.roomUsers.get(roomId).size
      },
      timestamp: new Date().toISOString()
    });

    logger.info(`用户 ${userInfo.username} 加入房间 ${roomId}`);
  }

  async handleLeaveRoom(socket, data) {
    const { roomId } = data;
    const userId = socket.userId;
    const userInfo = socket.userInfo;

    // 离开Socket房间
    socket.leave(roomId);

    // 更新房间用户列表
    if (this.roomUsers.has(roomId)) {
      this.roomUsers.get(roomId).delete(userId);
      if (this.roomUsers.get(roomId).size === 0) {
        this.roomUsers.delete(roomId);
      }
    }

    // 更新用户在线状态
    const chatRoom = await ChatRoom.findOne({ roomId });
    if (chatRoom) {
      await chatRoom.updateMemberOnlineStatus(userId, false);
    }

    // 通知房间其他用户
    socket.to(roomId).emit('user_left', {
      userId,
      username: userInfo.username,
      timestamp: new Date().toISOString()
    });

    socket.emit('room_left', {
      roomId,
      timestamp: new Date().toISOString()
    });

    logger.info(`用户 ${userInfo.username} 离开房间 ${roomId}`);
  }

  async handleSendMessage(socket, data) {
    const {
      roomId,
      content,
      messageType = 'text',
      replyTo,
      mediaInfo,
      locationInfo
    } = data;

    const userId = socket.userId;
    const userInfo = socket.userInfo;

    // 验证聊天室
    const chatRoom = await ChatRoom.findOne({ roomId });
    if (!chatRoom) {
      throw new Error('聊天室不存在');
    }

    // 检查用户权限
    const member = chatRoom.members.find(m => m.userId.toString() === userId);
    if (!member) {
      throw new Error('您不是该聊天室的成员');
    }

    if (member.isMuted && member.mutedUntil > new Date()) {
      throw new Error('您已被禁言');
    }

    if (!member.permissions.canSendMessage) {
      throw new Error('您没有发送消息的权限');
    }

    // 创建消息
    const messageData = {
      senderId: userId,
      senderUsername: userInfo.username,
      senderAvatar: userInfo.avatar,
      chatRoomId: chatRoom._id,
      chatRoomType: chatRoom.type,
      content,
      messageType,
      replyTo,
      mediaInfo,
      locationInfo,
      sentAt: new Date()
    };

    // 如果是私聊，设置接收者
    if (chatRoom.type === 'private') {
      const receiver = chatRoom.members.find(m => m.userId.toString() !== userId);
      if (receiver) {
        messageData.receiverId = receiver.userId;
        messageData.receiverUsername = receiver.username;
      }
    }

    const message = new Message(messageData);
    await message.save();

    // 更新聊天室最后消息
    await chatRoom.updateLastMessage({
      messageId: message.messageId,
      senderId: userId,
      senderUsername: userInfo.username,
      content,
      messageType,
      sentAt: message.sentAt
    });

    // 构建消息响应
    const messageResponse = {
      messageId: message.messageId,
      senderId: userId,
      senderUsername: userInfo.username,
      senderAvatar: userInfo.avatar,
      content,
      messageType,
      replyTo,
      mediaInfo,
      locationInfo,
      sentAt: message.sentAt,
      roomId
    };

    // 发送给房间所有用户
    this.io.to(roomId).emit('new_message', messageResponse);

    // 如果是私聊，也发送给接收者的个人房间
    if (chatRoom.type === 'private' && messageData.receiverId) {
      this.io.to(`user_${messageData.receiverId}`).emit('private_message', messageResponse);
    }

    // 发送推送通知给离线用户
    await this.sendPushNotifications(chatRoom, message, userInfo);

    // 缓存最近消息
    await this.cacheRecentMessage(roomId, messageResponse);

    logger.info(`消息发送成功: ${userInfo.username} -> ${roomId}`);

    // 确认消息发送成功
    socket.emit('message_sent', {
      messageId: message.messageId,
      timestamp: message.sentAt
    });
  }

  async handleMarkRead(socket, data) {
    const { messageIds, roomId } = data;
    const userId = socket.userId;
    const userInfo = socket.userInfo;

    if (!Array.isArray(messageIds) || messageIds.length === 0) {
      return;
    }

    // 批量标记消息为已读
    const messages = await Message.find({
      messageId: { $in: messageIds },
      chatRoomId: await this.getChatRoomObjectId(roomId)
    });

    const readPromises = messages.map(message => 
      message.markAsRead(userId, userInfo.username)
    );

    await Promise.all(readPromises);

    // 通知发送者消息已被读取
    const readReceipts = messages.map(message => ({
      messageId: message.messageId,
      readBy: userId,
      readAt: new Date().toISOString()
    }));

    socket.to(roomId).emit('messages_read', {
      readReceipts,
      readBy: {
        userId,
        username: userInfo.username
      }
    });

    logger.debug(`用户 ${userInfo.username} 标记 ${messageIds.length} 条消息为已读`);
  }

  handleTyping(socket, data) {
    const { roomId } = data;
    const userInfo = socket.userInfo;

    socket.to(roomId).emit('user_typing', {
      userId: socket.userId,
      username: userInfo.username,
      timestamp: new Date().toISOString()
    });
  }

  handleStopTyping(socket, data) {
    const { roomId } = data;
    const userInfo = socket.userInfo;

    socket.to(roomId).emit('user_stop_typing', {
      userId: socket.userId,
      username: userInfo.username,
      timestamp: new Date().toISOString()
    });
  }

  async handleMessageReaction(socket, data) {
    const { messageId, emoji, action } = data; // action: 'add' or 'remove'
    const userId = socket.userId;
    const userInfo = socket.userInfo;

    const message = await Message.findOne({ messageId });
    if (!message) {
      throw new Error('消息不存在');
    }

    if (action === 'add') {
      await message.addReaction(userId, userInfo.username, emoji);
    } else if (action === 'remove') {
      await message.removeReaction(userId);
    }

    // 通知房间所有用户
    const roomId = await this.getChatRoomId(message.chatRoomId);
    this.io.to(roomId).emit('message_reaction_updated', {
      messageId,
      reactions: message.reactions,
      action,
      userId,
      emoji
    });
  }

  handleGetOnlineUsers(socket, data) {
    const { roomId } = data;
    
    const onlineUsers = [];
    if (this.roomUsers.has(roomId)) {
      for (const userId of this.roomUsers.get(roomId)) {
        const socketId = this.connectedUsers.get(userId);
        if (socketId && this.userSockets.has(socketId)) {
          onlineUsers.push(this.userSockets.get(socketId));
        }
      }
    }

    socket.emit('online_users', {
      roomId,
      users: onlineUsers,
      count: onlineUsers.length
    });
  }

  handleDisconnection(socket, reason) {
    const userId = socket.userId;
    const userInfo = socket.userInfo;

    logger.info(`用户断开连接: ${userInfo?.username} (${userId}), 原因: ${reason}`);

    // 清理连接记录
    this.connectedUsers.delete(userId);
    this.userSockets.delete(socket.id);

    // 从所有房间移除用户
    for (const [roomId, users] of this.roomUsers.entries()) {
      if (users.has(userId)) {
        users.delete(userId);
        
        // 通知房间其他用户
        socket.to(roomId).emit('user_left', {
          userId,
          username: userInfo?.username,
          timestamp: new Date().toISOString()
        });

        // 更新数据库中的在线状态
        this.updateUserOfflineStatus(userId, roomId);
      }
    }

    // 通知用户下线
    this.broadcastUserStatus(userId, false);
  }

  async updateUserOfflineStatus(userId, roomId) {
    try {
      const chatRoom = await ChatRoom.findOne({ roomId });
      if (chatRoom) {
        await chatRoom.updateMemberOnlineStatus(userId, false);
      }
    } catch (error) {
      logger.error('更新用户离线状态失败:', error);
    }
  }

  broadcastUserStatus(userId, isOnline) {
    // 广播用户状态变化给所有相关用户
    this.io.emit('user_status_changed', {
      userId,
      isOnline,
      timestamp: new Date().toISOString()
    });
  }

  async sendPushNotifications(chatRoom, message, senderInfo) {
    try {
      // 获取离线用户
      const offlineMembers = chatRoom.members.filter(member => 
        !member.isOnline && member.userId.toString() !== senderInfo.id
      );

      if (offlineMembers.length === 0) return;

      // 这里应该调用推送服务发送通知
      // 暂时记录日志
      logger.info(`需要发送推送通知给 ${offlineMembers.length} 个离线用户`);
      
      // TODO: 实现推送通知逻辑
      // await pushNotificationService.send(offlineMembers, {
      //   title: `${senderInfo.username} 发来新消息`,
      //   body: message.content,
      //   data: {
      //     roomId: chatRoom.roomId,
      //     messageId: message.messageId
      //   }
      // });
      
    } catch (error) {
      logger.error('发送推送通知失败:', error);
    }
  }

  async cacheRecentMessage(roomId, message) {
    try {
      const cacheKey = `recent_messages:${roomId}`;
      await redisClient.lpush(cacheKey, JSON.stringify(message));
      await redisClient.ltrim(cacheKey, 0, 99); // 保留最近100条消息
      await redisClient.expire(cacheKey, 3600); // 1小时过期
    } catch (error) {
      logger.error('缓存消息失败:', error);
    }
  }

  async getChatRoomObjectId(roomId) {
    const chatRoom = await ChatRoom.findOne({ roomId });
    return chatRoom ? chatRoom._id : null;
  }

  async getChatRoomId(objectId) {
    const chatRoom = await ChatRoom.findById(objectId);
    return chatRoom ? chatRoom.roomId : null;
  }

  // 获取连接统计
  getConnectionStats() {
    return {
      connectedUsers: this.connectedUsers.size,
      activeRooms: this.roomUsers.size,
      totalSockets: this.userSockets.size
    };
  }

  // 向特定用户发送消息
  sendToUser(userId, event, data) {
    const socketId = this.connectedUsers.get(userId);
    if (socketId) {
      this.io.to(socketId).emit(event, data);
      return true;
    }
    return false;
  }

  // 向房间发送消息
  sendToRoom(roomId, event, data) {
    this.io.to(roomId).emit(event, data);
  }

  // 广播消息给所有连接的用户
  broadcast(event, data) {
    this.io.emit(event, data);
  }
}

module.exports = new SocketService();