/**
 * Jest测试环境配置
 * 设置测试数据库连接、模拟数据等
 */

const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const Redis = require('ioredis-mock');

// 全局变量
global.mongoServer = null;
global.redisClient = null;

/**
 * 测试环境初始化
 */
beforeAll(async () => {
  // 设置测试环境变量
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'test-jwt-secret';
  process.env.LOG_LEVEL = 'error';
  
  // 启动内存MongoDB
  global.mongoServer = await MongoMemoryServer.create();
  const mongoUri = global.mongoServer.getUri();
  
  // 连接测试数据库
  await mongoose.connect(mongoUri, {
    useNewUrlParser: true,
    useUnifiedTopology: true,
  });
  
  // 创建模拟Redis客户端
  global.redisClient = new Redis();
});

/**
 * 每个测试前清理数据
 */
beforeEach(async () => {
  // 清理MongoDB集合
  const collections = mongoose.connection.collections;
  for (const key in collections) {
    const collection = collections[key];
    await collection.deleteMany({});
  }
  
  // 清理Redis数据
  await global.redisClient.flushall();
});

/**
 * 测试环境清理
 */
afterAll(async () => {
  // 关闭数据库连接
  await mongoose.connection.dropDatabase();
  await mongoose.connection.close();
  
  // 停止内存MongoDB
  if (global.mongoServer) {
    await global.mongoServer.stop();
  }
  
  // 关闭Redis连接
  if (global.redisClient) {
    global.redisClient.disconnect();
  }
});

/**
 * 测试工具函数
 */
global.testUtils = {
  // 创建测试用户
  createTestUser: (overrides = {}) => ({
    username: 'testuser',
    email: 'test@example.com',
    password: 'password123',
    profile: {
      nickname: '测试用户',
      avatar: 'https://example.com/avatar.jpg',
      gameInfo: {
        platform: 'PS5',
        level: 85,
        position: 'PG',
        playStyle: 'balanced'
      }
    },
    ...overrides
  }),
  
  // 创建测试房间
  createTestRoom: (overrides = {}) => ({
    name: '测试房间',
    description: '这是一个测试房间',
    gameMode: '5v5',
    maxMembers: 10,
    isPrivate: false,
    settings: {
      difficulty: 'pro',
      quarter: 12,
      gameSpeed: 50
    },
    ...overrides
  }),
  
  // 创建测试消息
  createTestMessage: (overrides = {}) => ({
    content: '这是一条测试消息',
    type: 'text',
    sender: null, // 需要在测试中设置
    room: null,   // 需要在测试中设置
    ...overrides
  }),
  
  // 生成JWT Token
  generateToken: (payload = {}) => {
    const jwt = require('jsonwebtoken');
    return jwt.sign(
      { userId: 'test-user-id', ...payload },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
  },
  
  // 模拟Socket.IO客户端
  createMockSocket: (userId = 'test-user-id') => ({
    id: 'mock-socket-id',
    userId,
    join: jest.fn(),
    leave: jest.fn(),
    emit: jest.fn(),
    broadcast: {
      to: jest.fn().mockReturnThis(),
      emit: jest.fn()
    },
    to: jest.fn().mockReturnThis(),
    handshake: {
      auth: {
        token: global.testUtils.generateToken({ userId })
      }
    }
  }),
  
  // 等待异步操作
  sleep: (ms) => new Promise(resolve => setTimeout(resolve, ms)),
  
  // 模拟文件上传
  createMockFile: (filename = 'test.jpg', mimetype = 'image/jpeg') => ({
    fieldname: 'file',
    originalname: filename,
    encoding: '7bit',
    mimetype,
    size: 1024,
    buffer: Buffer.from('mock file content'),
    destination: '/tmp',
    filename: `test_${Date.now()}_${filename}`,
    path: `/tmp/test_${Date.now()}_${filename}`
  })
};

// 全局错误处理
process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
});

process.on('uncaughtException', (error) => {
  console.error('Uncaught Exception:', error);
});

// Jest配置
jest.setTimeout(30000); // 30秒超时