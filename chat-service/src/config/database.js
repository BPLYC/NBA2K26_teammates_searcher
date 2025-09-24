const mongoose = require('mongoose');
const logger = require('../utils/logger');

// MongoDB连接配置
const mongoConfig = {
  useNewUrlParser: true,
  useUnifiedTopology: true,
  maxPoolSize: parseInt(process.env.MONGO_MAX_POOL_SIZE) || 10,
  serverSelectionTimeoutMS: parseInt(process.env.MONGO_SERVER_SELECTION_TIMEOUT) || 5000,
  socketTimeoutMS: parseInt(process.env.MONGO_SOCKET_TIMEOUT) || 45000,
  bufferCommands: false,
  autoIndex: process.env.NODE_ENV !== 'production',
  autoCreate: process.env.NODE_ENV !== 'production'
};

// 构建MongoDB连接字符串
const buildConnectionString = () => {
  const {
    MONGO_HOST = 'localhost',
    MONGO_PORT = '27017',
    MONGO_DB_NAME = 'nba2k_chat',
    MONGO_USERNAME,
    MONGO_PASSWORD,
    MONGO_AUTH_SOURCE = 'admin',
    MONGO_REPLICA_SET,
    MONGO_SSL = 'false'
  } = process.env;

  let connectionString = 'mongodb://';

  // 添加认证信息
  if (MONGO_USERNAME && MONGO_PASSWORD) {
    connectionString += `${encodeURIComponent(MONGO_USERNAME)}:${encodeURIComponent(MONGO_PASSWORD)}@`;
  }

  // 添加主机和端口
  connectionString += `${MONGO_HOST}:${MONGO_PORT}`;

  // 添加数据库名
  connectionString += `/${MONGO_DB_NAME}`;

  // 添加查询参数
  const queryParams = [];
  
  if (MONGO_AUTH_SOURCE && MONGO_USERNAME) {
    queryParams.push(`authSource=${MONGO_AUTH_SOURCE}`);
  }
  
  if (MONGO_REPLICA_SET) {
    queryParams.push(`replicaSet=${MONGO_REPLICA_SET}`);
  }
  
  if (MONGO_SSL === 'true') {
    queryParams.push('ssl=true');
  }

  if (queryParams.length > 0) {
    connectionString += `?${queryParams.join('&')}`;
  }

  return connectionString;
};

// 数据库连接函数
const connectDatabase = async () => {
  try {
    const connectionString = buildConnectionString();
    
    logger.info('正在连接MongoDB数据库...', {
      host: process.env.MONGO_HOST || 'localhost',
      port: process.env.MONGO_PORT || '27017',
      database: process.env.MONGO_DB_NAME || 'nba2k_chat',
      category: 'database'
    });

    await mongoose.connect(connectionString, mongoConfig);

    logger.info('MongoDB数据库连接成功', {
      host: mongoose.connection.host,
      port: mongoose.connection.port,
      database: mongoose.connection.name,
      readyState: mongoose.connection.readyState,
      category: 'database'
    });

    return mongoose.connection;
  } catch (error) {
    logger.error('MongoDB数据库连接失败', {
      error: error.message,
      stack: error.stack,
      category: 'database'
    });
    throw error;
  }
};

// 数据库事件监听
const setupDatabaseEventListeners = () => {
  const db = mongoose.connection;

  // 连接成功
  db.on('connected', () => {
    logger.info('MongoDB连接已建立', {
      host: db.host,
      port: db.port,
      database: db.name,
      category: 'database'
    });
  });

  // 连接错误
  db.on('error', (error) => {
    logger.error('MongoDB连接错误', {
      error: error.message,
      stack: error.stack,
      category: 'database'
    });
  });

  // 连接断开
  db.on('disconnected', () => {
    logger.warn('MongoDB连接已断开', {
      category: 'database'
    });
  });

  // 重新连接
  db.on('reconnected', () => {
    logger.info('MongoDB已重新连接', {
      category: 'database'
    });
  });

  // 连接超时
  db.on('timeout', () => {
    logger.warn('MongoDB连接超时', {
      category: 'database'
    });
  });

  // 连接关闭
  db.on('close', () => {
    logger.info('MongoDB连接已关闭', {
      category: 'database'
    });
  });
};

// 优雅关闭数据库连接
const closeDatabaseConnection = async () => {
  try {
    logger.info('正在关闭MongoDB连接...', {
      category: 'database'
    });

    await mongoose.connection.close();

    logger.info('MongoDB连接已关闭', {
      category: 'database'
    });
  } catch (error) {
    logger.error('关闭MongoDB连接时发生错误', {
      error: error.message,
      stack: error.stack,
      category: 'database'
    });
    throw error;
  }
};

// 数据库健康检查
const checkDatabaseHealth = async () => {
  try {
    const adminDb = mongoose.connection.db.admin();
    const result = await adminDb.ping();
    
    return {
      status: 'healthy',
      ping: result.ok === 1,
      readyState: mongoose.connection.readyState,
      host: mongoose.connection.host,
      port: mongoose.connection.port,
      database: mongoose.connection.name
    };
  } catch (error) {
    logger.error('数据库健康检查失败', {
      error: error.message,
      category: 'database'
    });
    
    return {
      status: 'unhealthy',
      error: error.message,
      readyState: mongoose.connection.readyState
    };
  }
};

// 获取数据库统计信息
const getDatabaseStats = async () => {
  try {
    const db = mongoose.connection.db;
    const stats = await db.stats();
    
    return {
      collections: stats.collections,
      dataSize: stats.dataSize,
      storageSize: stats.storageSize,
      indexes: stats.indexes,
      indexSize: stats.indexSize,
      objects: stats.objects,
      avgObjSize: stats.avgObjSize
    };
  } catch (error) {
    logger.error('获取数据库统计信息失败', {
      error: error.message,
      category: 'database'
    });
    throw error;
  }
};

// 创建数据库索引
const createIndexes = async () => {
  try {
    logger.info('正在创建数据库索引...', {
      category: 'database'
    });

    // 消息集合索引
    await mongoose.connection.db.collection('messages').createIndexes([
      { key: { roomId: 1, createdAt: -1 } },
      { key: { senderId: 1, createdAt: -1 } },
      { key: { messageType: 1 } },
      { key: { isDeleted: 1 } },
      { key: { content: 'text' } }, // 文本搜索索引
      { key: { createdAt: 1 }, expireAfterSeconds: 60 * 60 * 24 * 365 } // TTL索引，1年后过期
    ]);

    // 聊天室集合索引
    await mongoose.connection.db.collection('chatrooms').createIndexes([
      { key: { 'members.userId': 1 } },
      { key: { type: 1 } },
      { key: { isPrivate: 1 } },
      { key: { createdAt: -1 } },
      { key: { lastActivity: -1 } },
      { key: { name: 'text', description: 'text' } } // 文本搜索索引
    ]);

    logger.info('数据库索引创建完成', {
      category: 'database'
    });
  } catch (error) {
    logger.error('创建数据库索引失败', {
      error: error.message,
      stack: error.stack,
      category: 'database'
    });
    throw error;
  }
};

// 数据库备份（简单实现）
const backupDatabase = async () => {
  try {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupName = `chat_backup_${timestamp}`;
    
    logger.info('开始数据库备份', {
      backupName,
      category: 'database'
    });

    // 这里可以集成mongodump或其他备份工具
    // 简单示例：导出重要集合的数据
    const collections = ['messages', 'chatrooms'];
    const backupData = {};

    for (const collectionName of collections) {
      const collection = mongoose.connection.db.collection(collectionName);
      const data = await collection.find({}).toArray();
      backupData[collectionName] = data;
    }

    logger.info('数据库备份完成', {
      backupName,
      collections: Object.keys(backupData),
      totalRecords: Object.values(backupData).reduce((sum, data) => sum + data.length, 0),
      category: 'database'
    });

    return backupData;
  } catch (error) {
    logger.error('数据库备份失败', {
      error: error.message,
      stack: error.stack,
      category: 'database'
    });
    throw error;
  }
};

module.exports = {
  connectDatabase,
  setupDatabaseEventListeners,
  closeDatabaseConnection,
  checkDatabaseHealth,
  getDatabaseStats,
  createIndexes,
  backupDatabase,
  mongoose
};