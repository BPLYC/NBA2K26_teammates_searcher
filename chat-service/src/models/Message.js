const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema({
  // 基本信息
  messageId: {
    type: String,
    required: true,
    unique: true,
    default: () => require('uuid').v4()
  },
  
  // 发送者信息
  senderId: {
    type: mongoose.Schema.Types.ObjectId,
    required: true
  },
  senderUsername: {
    type: String,
    required: true,
    trim: true
  },
  senderAvatar: {
    type: String,
    default: ''
  },
  
  // 接收者信息
  receiverId: {
    type: mongoose.Schema.Types.ObjectId
  },
  receiverUsername: {
    type: String,
    trim: true
  },
  
  // 聊天室信息
  chatRoomId: {
    type: mongoose.Schema.Types.ObjectId,
    required: true
  },
  chatRoomType: {
    type: String,
    enum: ['private', 'team', 'group', 'system'],
    required: true
  },
  
  // 消息内容
  content: {
    type: String,
    required: true,
    maxlength: 2000
  },
  messageType: {
    type: String,
    enum: ['text', 'image', 'voice', 'video', 'file', 'location', 'system', 'invitation', 'notification'],
    default: 'text'
  },
  
  // 媒体文件信息
  mediaInfo: {
    fileName: String,
    fileSize: Number,
    fileType: String,
    fileUrl: String,
    thumbnailUrl: String,
    duration: Number, // 语音/视频时长（秒）
    width: Number,    // 图片/视频宽度
    height: Number    // 图片/视频高度
  },
  
  // 位置信息
  locationInfo: {
    latitude: Number,
    longitude: Number,
    address: String,
    name: String
  },
  
  // 系统消息信息
  systemInfo: {
    type: {
      type: String,
      enum: ['join', 'leave', 'kick', 'promote', 'demote', 'announcement', 'warning']
    },
    targetUserId: mongoose.Schema.Types.ObjectId,
    targetUsername: String,
    data: mongoose.Schema.Types.Mixed
  },
  
  // 邀请信息
  invitationInfo: {
    type: {
      type: String,
      enum: ['team_join', 'match_request', 'friend_request']
    },
    targetId: mongoose.Schema.Types.ObjectId,
    status: {
      type: String,
      enum: ['pending', 'accepted', 'rejected', 'expired'],
      default: 'pending'
    },
    expiresAt: Date,
    data: mongoose.Schema.Types.Mixed
  },
  
  // 消息状态
  status: {
    type: String,
    enum: ['sending', 'sent', 'delivered', 'read', 'failed'],
    default: 'sent',
    index: true
  },
  
  // 回复信息
  replyTo: {
    messageId: String,
    senderId: mongoose.Schema.Types.ObjectId,
    senderUsername: String,
    content: String,
    messageType: String
  },
  
  // 转发信息
  forwardFrom: {
    originalMessageId: String,
    originalSenderId: mongoose.Schema.Types.ObjectId,
    originalSenderUsername: String,
    forwardCount: {
      type: Number,
      default: 0
    }
  },
  
  // 编辑信息
  editHistory: [{
    content: String,
    editedAt: {
      type: Date,
      default: Date.now
    }
  }],
  isEdited: {
    type: Boolean,
    default: false
  },
  
  // 删除信息
  isDeleted: {
    type: Boolean,
    default: false,
    index: true
  },
  deletedAt: Date,
  deletedBy: mongoose.Schema.Types.ObjectId,
  
  // 已读信息
  readBy: [{
    userId: mongoose.Schema.Types.ObjectId,
    username: String,
    readAt: {
      type: Date,
      default: Date.now
    }
  }],
  
  // 反应信息
  reactions: [{
    userId: mongoose.Schema.Types.ObjectId,
    username: String,
    emoji: String,
    createdAt: {
      type: Date,
      default: Date.now
    }
  }],
  
  // 提及信息
  mentions: [{
    userId: mongoose.Schema.Types.ObjectId,
    username: String,
    position: Number // 在消息中的位置
  }],
  
  // 标签
  tags: [String],
  
  // 优先级
  priority: {
    type: String,
    enum: ['low', 'normal', 'high', 'urgent'],
    default: 'normal'
  },
  
  // 时间信息
  sentAt: {
    type: Date,
    default: Date.now,
    index: true
  },
  deliveredAt: Date,
  readAt: Date,
  
  // 元数据
  metadata: {
    clientVersion: String,
    platform: String,
    deviceInfo: String,
    ipAddress: String,
    userAgent: String
  }
}, {
  timestamps: true,
  versionKey: false
});

// 索引
messageSchema.index({ chatRoomId: 1, sentAt: -1 });
messageSchema.index({ senderId: 1, sentAt: -1 });
messageSchema.index({ receiverId: 1, sentAt: -1 });
messageSchema.index({ messageType: 1, sentAt: -1 });
messageSchema.index({ status: 1, sentAt: -1 });
messageSchema.index({ 'mentions.userId': 1, sentAt: -1 });
messageSchema.index({ tags: 1, sentAt: -1 });

// 复合索引
messageSchema.index({ chatRoomId: 1, messageType: 1, sentAt: -1 });
messageSchema.index({ senderId: 1, chatRoomId: 1, sentAt: -1 });
messageSchema.index({ chatRoomType: 1, sentAt: -1 });

// 文本搜索索引
messageSchema.index({ 
  content: 'text', 
  senderUsername: 'text',
  receiverUsername: 'text'
});

// 虚拟字段
messageSchema.virtual('isRead').get(function() {
  return this.status === 'read';
});

messageSchema.virtual('readCount').get(function() {
  return this.readBy ? this.readBy.length : 0;
});

messageSchema.virtual('reactionCount').get(function() {
  return this.reactions ? this.reactions.length : 0;
});

messageSchema.virtual('mentionCount').get(function() {
  return this.mentions ? this.mentions.length : 0;
});

// 中间件
messageSchema.pre('save', function(next) {
  // 设置消息ID
  if (!this.messageId) {
    this.messageId = require('uuid').v4();
  }
  
  // 验证媒体消息
  if (this.messageType !== 'text' && !this.mediaInfo && !this.locationInfo && !this.systemInfo && !this.invitationInfo) {
    return next(new Error('非文本消息必须包含相应的信息'));
  }
  
  // 验证系统消息
  if (this.messageType === 'system' && !this.systemInfo) {
    return next(new Error('系统消息必须包含systemInfo'));
  }
  
  // 验证邀请消息
  if (this.messageType === 'invitation' && !this.invitationInfo) {
    return next(new Error('邀请消息必须包含invitationInfo'));
  }
  
  next();
});

messageSchema.pre('find', function() {
  this.where({ isDeleted: { $ne: true } });
});

messageSchema.pre('findOne', function() {
  this.where({ isDeleted: { $ne: true } });
});

messageSchema.pre('findOneAndUpdate', function() {
  this.where({ isDeleted: { $ne: true } });
});

// 实例方法
messageSchema.methods.markAsRead = function(userId, username) {
  if (!this.readBy.some(read => read.userId.toString() === userId.toString())) {
    this.readBy.push({
      userId,
      username,
      readAt: new Date()
    });
    
    if (this.status !== 'read') {
      this.status = 'read';
      this.readAt = new Date();
    }
  }
  return this.save();
};

messageSchema.methods.addReaction = function(userId, username, emoji) {
  // 移除用户之前的反应
  this.reactions = this.reactions.filter(reaction => 
    reaction.userId.toString() !== userId.toString()
  );
  
  // 添加新反应
  this.reactions.push({
    userId,
    username,
    emoji,
    createdAt: new Date()
  });
  
  return this.save();
};

messageSchema.methods.removeReaction = function(userId) {
  this.reactions = this.reactions.filter(reaction => 
    reaction.userId.toString() !== userId.toString()
  );
  return this.save();
};

messageSchema.methods.editContent = function(newContent) {
  // 保存编辑历史
  this.editHistory.push({
    content: this.content,
    editedAt: new Date()
  });
  
  this.content = newContent;
  this.isEdited = true;
  
  return this.save();
};

messageSchema.methods.softDelete = function(deletedBy) {
  this.isDeleted = true;
  this.deletedAt = new Date();
  this.deletedBy = deletedBy;
  return this.save();
};

messageSchema.methods.addMention = function(userId, username, position) {
  if (!this.mentions.some(mention => mention.userId.toString() === userId.toString())) {
    this.mentions.push({
      userId,
      username,
      position
    });
  }
  return this.save();
};

// 静态方法
messageSchema.statics.findByChatRoom = function(chatRoomId, options = {}) {
  const {
    page = 1,
    limit = 50,
    messageType,
    startDate,
    endDate,
    senderId
  } = options;
  
  const query = { chatRoomId };
  
  if (messageType) {
    query.messageType = messageType;
  }
  
  if (startDate || endDate) {
    query.sentAt = {};
    if (startDate) query.sentAt.$gte = new Date(startDate);
    if (endDate) query.sentAt.$lte = new Date(endDate);
  }
  
  if (senderId) {
    query.senderId = senderId;
  }
  
  return this.find(query)
    .sort({ sentAt: -1 })
    .limit(limit * 1)
    .skip((page - 1) * limit)
    .populate('senderId', 'username avatar')
    .populate('receiverId', 'username avatar');
};

messageSchema.statics.findUnreadMessages = function(userId, chatRoomId) {
  const query = {
    chatRoomId,
    senderId: { $ne: userId },
    'readBy.userId': { $ne: userId }
  };
  
  return this.find(query)
    .sort({ sentAt: -1 })
    .populate('senderId', 'username avatar');
};

messageSchema.statics.getMessageStats = function(chatRoomId, startDate, endDate) {
  const matchStage = { chatRoomId: new mongoose.Types.ObjectId(chatRoomId) };
  
  if (startDate || endDate) {
    matchStage.sentAt = {};
    if (startDate) matchStage.sentAt.$gte = new Date(startDate);
    if (endDate) matchStage.sentAt.$lte = new Date(endDate);
  }
  
  return this.aggregate([
    { $match: matchStage },
    {
      $group: {
        _id: null,
        totalMessages: { $sum: 1 },
        messageTypes: {
          $push: '$messageType'
        },
        uniqueSenders: {
          $addToSet: '$senderId'
        },
        avgReactions: {
          $avg: { $size: '$reactions' }
        }
      }
    },
    {
      $project: {
        totalMessages: 1,
        messageTypeStats: {
          $reduce: {
            input: '$messageTypes',
            initialValue: {},
            in: {
              $mergeObjects: [
                '$$value',
                {
                  $arrayToObject: [[
                    { k: '$$this', v: { $add: [{ $ifNull: [{ $getField: { field: '$$this', input: '$$value' } }, 0] }, 1] } }
                  ]]
                }
              ]
            }
          }
        },
        uniqueSenderCount: { $size: '$uniqueSenders' },
        avgReactions: { $round: ['$avgReactions', 2] }
      }
    }
  ]);
};

messageSchema.statics.searchMessages = function(chatRoomId, searchText, options = {}) {
  const {
    page = 1,
    limit = 20,
    messageType,
    senderId
  } = options;
  
  const query = {
    chatRoomId,
    $text: { $search: searchText }
  };
  
  if (messageType) {
    query.messageType = messageType;
  }
  
  if (senderId) {
    query.senderId = senderId;
  }
  
  return this.find(query, { score: { $meta: 'textScore' } })
    .sort({ score: { $meta: 'textScore' }, sentAt: -1 })
    .limit(limit * 1)
    .skip((page - 1) * limit)
    .populate('senderId', 'username avatar');
};

module.exports = mongoose.model('Message', messageSchema);