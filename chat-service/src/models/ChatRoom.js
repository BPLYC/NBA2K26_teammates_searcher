const mongoose = require('mongoose');

const chatRoomSchema = new mongoose.Schema({
  // 基本信息
  roomId: {
    type: String,
    required: true,
    unique: true,
    default: () => require('uuid').v4()
  },
  name: {
    type: String,
    required: true,
    trim: true,
    maxlength: 50
  },
  description: {
    type: String,
    trim: true,
    maxlength: 200
  },
  avatar: {
    type: String,
    default: ''
  },
  
  // 聊天室类型
  type: {
    type: String,
    enum: ['private', 'team', 'group', 'system'],
    required: true,
    index: true
  },
  
  // 关联信息
  teamId: {
    type: mongoose.Schema.Types.ObjectId
  },
  matchId: {
    type: mongoose.Schema.Types.ObjectId
  },
  
  // 成员信息
  members: [{
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true
    },
    username: {
      type: String,
      required: true
    },
    avatar: String,
    role: {
      type: String,
      enum: ['owner', 'admin', 'member'],
      default: 'member'
    },
    joinedAt: {
      type: Date,
      default: Date.now
    },
    lastActiveAt: {
      type: Date,
      default: Date.now
    },
    isOnline: {
      type: Boolean,
      default: false
    },
    permissions: {
      canSendMessage: {
        type: Boolean,
        default: true
      },
      canSendMedia: {
        type: Boolean,
        default: true
      },
      canInviteMembers: {
        type: Boolean,
        default: false
      },
      canKickMembers: {
        type: Boolean,
        default: false
      },
      canEditRoom: {
        type: Boolean,
        default: false
      }
    },
    mutedUntil: Date,
    isMuted: {
      type: Boolean,
      default: false
    }
  }],
  
  // 聊天室设置
  settings: {
    isPublic: {
      type: Boolean,
      default: false
    },
    allowInvites: {
      type: Boolean,
      default: true
    },
    requireApproval: {
      type: Boolean,
      default: false
    },
    maxMembers: {
      type: Number,
      default: 100,
      min: 2,
      max: 500
    },
    messageRetentionDays: {
      type: Number,
      default: 90
    },
    allowFileUpload: {
      type: Boolean,
      default: true
    },
    maxFileSize: {
      type: Number,
      default: 10485760 // 10MB
    },
    allowedFileTypes: {
      type: [String],
      default: ['image/jpeg', 'image/png', 'image/gif', 'application/pdf', 'text/plain']
    }
  },
  
  // 状态信息
  status: {
    type: String,
    enum: ['active', 'archived', 'deleted', 'suspended'],
    default: 'active',
    index: true
  },
  
  // 最后消息信息
  lastMessage: {
    messageId: String,
    senderId: mongoose.Schema.Types.ObjectId,
    senderUsername: String,
    content: String,
    messageType: String,
    sentAt: Date
  },
  
  // 统计信息
  stats: {
    totalMessages: {
      type: Number,
      default: 0
    },
    totalMembers: {
      type: Number,
      default: 0
    },
    activeMembers: {
      type: Number,
      default: 0
    },
    lastActivityAt: {
      type: Date,
      default: Date.now
    }
  },
  
  // 置顶消息
  pinnedMessages: [{
    messageId: String,
    content: String,
    senderId: mongoose.Schema.Types.ObjectId,
    senderUsername: String,
    pinnedAt: {
      type: Date,
      default: Date.now
    },
    pinnedBy: mongoose.Schema.Types.ObjectId
  }],
  
  // 邀请链接
  inviteLinks: [{
    linkId: {
      type: String,
      default: () => require('uuid').v4()
    },
    createdBy: mongoose.Schema.Types.ObjectId,
    createdAt: {
      type: Date,
      default: Date.now
    },
    expiresAt: Date,
    maxUses: Number,
    currentUses: {
      type: Number,
      default: 0
    },
    isActive: {
      type: Boolean,
      default: true
    }
  }],
  
  // 标签
  tags: [String],
  
  // 时间信息
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    required: true
  },
  createdAt: {
    type: Date,
    default: Date.now,
    index: true
  },
  updatedAt: {
    type: Date,
    default: Date.now
  },
  archivedAt: Date,
  deletedAt: Date,
  
  // 元数据
  metadata: {
    source: String, // 创建来源：team, match, manual
    version: {
      type: Number,
      default: 1
    },
    migrationInfo: mongoose.Schema.Types.Mixed
  }
}, {
  timestamps: true,
  versionKey: false
});

// 索引
chatRoomSchema.index({ type: 1, status: 1 });
chatRoomSchema.index({ teamId: 1 });
chatRoomSchema.index({ matchId: 1 });
chatRoomSchema.index({ 'members.userId': 1 });
chatRoomSchema.index({ createdBy: 1, createdAt: -1 });
chatRoomSchema.index({ 'stats.lastActivityAt': -1 });
chatRoomSchema.index({ tags: 1 });

// 复合索引
chatRoomSchema.index({ type: 1, 'members.userId': 1 });
chatRoomSchema.index({ status: 1, 'stats.lastActivityAt': -1 });

// 文本搜索索引
chatRoomSchema.index({ 
  name: 'text', 
  description: 'text',
  tags: 'text'
});

// 虚拟字段
chatRoomSchema.virtual('memberCount').get(function() {
  return this.members ? this.members.length : 0;
});

chatRoomSchema.virtual('onlineMemberCount').get(function() {
  return this.members ? this.members.filter(member => member.isOnline).length : 0;
});

chatRoomSchema.virtual('isPrivate').get(function() {
  return this.type === 'private';
});

chatRoomSchema.virtual('isTeamRoom').get(function() {
  return this.type === 'team';
});

chatRoomSchema.virtual('isActive').get(function() {
  return this.status === 'active';
});

// 中间件
chatRoomSchema.pre('save', function(next) {
  // 设置房间ID
  if (!this.roomId) {
    this.roomId = require('uuid').v4();
  }
  
  // 更新统计信息
  this.stats.totalMembers = this.members.length;
  this.stats.activeMembers = this.members.filter(member => member.isOnline).length;
  
  // 验证私聊房间只能有2个成员
  if (this.type === 'private' && this.members.length !== 2) {
    return next(new Error('私聊房间必须有且仅有2个成员'));
  }
  
  // 验证成员数量不超过最大限制
  if (this.members.length > this.settings.maxMembers) {
    return next(new Error(`成员数量不能超过${this.settings.maxMembers}人`));
  }
  
  next();
});

chatRoomSchema.pre('find', function() {
  this.where({ status: { $ne: 'deleted' } });
});

chatRoomSchema.pre('findOne', function() {
  this.where({ status: { $ne: 'deleted' } });
});

chatRoomSchema.pre('findOneAndUpdate', function() {
  this.where({ status: { $ne: 'deleted' } });
});

// 实例方法
chatRoomSchema.methods.addMember = function(userId, username, avatar, role = 'member') {
  // 检查用户是否已经是成员
  const existingMember = this.members.find(member => 
    member.userId.toString() === userId.toString()
  );
  
  if (existingMember) {
    throw new Error('用户已经是房间成员');
  }
  
  // 检查成员数量限制
  if (this.members.length >= this.settings.maxMembers) {
    throw new Error(`房间成员数量已达到上限(${this.settings.maxMembers}人)`);
  }
  
  this.members.push({
    userId,
    username,
    avatar,
    role,
    joinedAt: new Date(),
    lastActiveAt: new Date(),
    isOnline: true
  });
  
  this.stats.totalMembers = this.members.length;
  this.stats.lastActivityAt = new Date();
  
  return this.save();
};

chatRoomSchema.methods.removeMember = function(userId) {
  const memberIndex = this.members.findIndex(member => 
    member.userId.toString() === userId.toString()
  );
  
  if (memberIndex === -1) {
    throw new Error('用户不是房间成员');
  }
  
  this.members.splice(memberIndex, 1);
  this.stats.totalMembers = this.members.length;
  this.stats.lastActivityAt = new Date();
  
  return this.save();
};

chatRoomSchema.methods.updateMemberRole = function(userId, newRole) {
  const member = this.members.find(member => 
    member.userId.toString() === userId.toString()
  );
  
  if (!member) {
    throw new Error('用户不是房间成员');
  }
  
  member.role = newRole;
  
  // 更新权限
  if (newRole === 'owner' || newRole === 'admin') {
    member.permissions = {
      canSendMessage: true,
      canSendMedia: true,
      canInviteMembers: true,
      canKickMembers: newRole === 'owner',
      canEditRoom: newRole === 'owner'
    };
  }
  
  return this.save();
};

chatRoomSchema.methods.muteMember = function(userId, duration) {
  const member = this.members.find(member => 
    member.userId.toString() === userId.toString()
  );
  
  if (!member) {
    throw new Error('用户不是房间成员');
  }
  
  member.isMuted = true;
  member.mutedUntil = new Date(Date.now() + duration);
  
  return this.save();
};

chatRoomSchema.methods.unmuteMember = function(userId) {
  const member = this.members.find(member => 
    member.userId.toString() === userId.toString()
  );
  
  if (!member) {
    throw new Error('用户不是房间成员');
  }
  
  member.isMuted = false;
  member.mutedUntil = null;
  
  return this.save();
};

chatRoomSchema.methods.updateMemberOnlineStatus = function(userId, isOnline) {
  const member = this.members.find(member => 
    member.userId.toString() === userId.toString()
  );
  
  if (member) {
    member.isOnline = isOnline;
    member.lastActiveAt = new Date();
    this.stats.activeMembers = this.members.filter(m => m.isOnline).length;
    return this.save();
  }
};

chatRoomSchema.methods.updateLastMessage = function(messageInfo) {
  this.lastMessage = {
    messageId: messageInfo.messageId,
    senderId: messageInfo.senderId,
    senderUsername: messageInfo.senderUsername,
    content: messageInfo.content,
    messageType: messageInfo.messageType,
    sentAt: messageInfo.sentAt || new Date()
  };
  
  this.stats.totalMessages += 1;
  this.stats.lastActivityAt = new Date();
  
  return this.save();
};

chatRoomSchema.methods.pinMessage = function(messageInfo, pinnedBy) {
  // 限制置顶消息数量
  if (this.pinnedMessages.length >= 10) {
    throw new Error('置顶消息数量已达到上限');
  }
  
  this.pinnedMessages.push({
    messageId: messageInfo.messageId,
    content: messageInfo.content,
    senderId: messageInfo.senderId,
    senderUsername: messageInfo.senderUsername,
    pinnedAt: new Date(),
    pinnedBy
  });
  
  return this.save();
};

chatRoomSchema.methods.unpinMessage = function(messageId) {
  this.pinnedMessages = this.pinnedMessages.filter(msg => 
    msg.messageId !== messageId
  );
  return this.save();
};

chatRoomSchema.methods.createInviteLink = function(createdBy, options = {}) {
  const {
    expiresIn = 7 * 24 * 60 * 60 * 1000, // 7天
    maxUses = null
  } = options;
  
  const inviteLink = {
    linkId: require('uuid').v4(),
    createdBy,
    createdAt: new Date(),
    expiresAt: expiresIn ? new Date(Date.now() + expiresIn) : null,
    maxUses,
    currentUses: 0,
    isActive: true
  };
  
  this.inviteLinks.push(inviteLink);
  return this.save().then(() => inviteLink);
};

chatRoomSchema.methods.archive = function() {
  this.status = 'archived';
  this.archivedAt = new Date();
  return this.save();
};

chatRoomSchema.methods.softDelete = function() {
  this.status = 'deleted';
  this.deletedAt = new Date();
  return this.save();
};

// 静态方法
chatRoomSchema.statics.findByMember = function(userId, options = {}) {
  const {
    type,
    status = 'active',
    page = 1,
    limit = 20
  } = options;
  
  const query = {
    'members.userId': userId,
    status
  };
  
  if (type) {
    query.type = type;
  }
  
  return this.find(query)
    .sort({ 'stats.lastActivityAt': -1 })
    .limit(limit * 1)
    .skip((page - 1) * limit)
    .populate('createdBy', 'username avatar')
    .populate('members.userId', 'username avatar');
};

chatRoomSchema.statics.findPrivateRoom = function(userId1, userId2) {
  return this.findOne({
    type: 'private',
    'members.userId': { $all: [userId1, userId2] }
  });
};

chatRoomSchema.statics.findTeamRoom = function(teamId) {
  return this.findOne({
    type: 'team',
    teamId
  });
};

chatRoomSchema.statics.searchRooms = function(searchText, options = {}) {
  const {
    type,
    isPublic = true,
    page = 1,
    limit = 20
  } = options;
  
  const query = {
    $text: { $search: searchText },
    'settings.isPublic': isPublic,
    status: 'active'
  };
  
  if (type) {
    query.type = type;
  }
  
  return this.find(query, { score: { $meta: 'textScore' } })
    .sort({ score: { $meta: 'textScore' }, 'stats.lastActivityAt': -1 })
    .limit(limit * 1)
    .skip((page - 1) * limit)
    .populate('createdBy', 'username avatar');
};

chatRoomSchema.statics.getActiveRooms = function(limit = 50) {
  return this.find({
    status: 'active',
    'stats.lastActivityAt': { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) }
  })
    .sort({ 'stats.lastActivityAt': -1 })
    .limit(limit)
    .populate('createdBy', 'username avatar');
};

module.exports = mongoose.model('ChatRoom', chatRoomSchema);