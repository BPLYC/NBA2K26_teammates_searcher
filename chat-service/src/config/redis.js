const Redis = require('ioredis');
const logger = require('../utils/logger');

// Redis连接配置
const redisConfig = {
  host: process.env.REDIS_HOST || 'localhost',
  port: parseInt(process.env.REDIS_PORT) || 6379,
  password: process.env.REDIS_PASSWORD || undefined,
  db: parseInt(process.env.REDIS_DB) || 0,
  keyPrefix: process.env.REDIS_KEY_PREFIX || 'chat:',
  
  // 连接配置
  connectTimeout: parseInt(process.env.REDIS_CONNECT_TIMEOUT) || 10000,
  commandTimeout: parseInt(process.env.REDIS_COMMAND_TIMEOUT) || 5000,
  lazyConnect: true,
  maxRetriesPerRequest: 1,
  retryDelayOnFailover: 100,
  enableReadyCheck: true,
  maxLoadingTimeout: 5000,
  
  // 重连配置
  retryDelayOnClusterDown: 300,
  retryDelayOnFailover: 100,
  
  // 连接池配置
  family: 4,
  keepAlive: true,
  
  // 序列化配置
  stringNumbers: false,
  
  // 脚本配置
  enableAutoPipelining: true,
  
  // 重试策略
  retryStrategy: (times) => {
    const delay = Math.min(times * 50, 2000);
    logger.warn('Redis重连尝试', {
      attempt: times,
      delay,
      category: 'redis'
    });
    return delay;
  },
  
  // 重连失败策略
  reconnectOnError: (err) => {
    const targetError = 'READONLY';
    return err.message.includes(targetError);
  }
};

// 创建Redis客户端
let redisClient = null;
let redisSubscriber = null;
let redisPublisher = null;

// 连接Redis
const connectRedis = async () => {
  try {
    logger.info('正在连接Redis...', {
      host: redisConfig.host,
      port: redisConfig.port,
      db: redisConfig.db,
      category: 'redis'
    });

    // 尝试连接Redis，如果失败则使用内存存储
    try {
      // 主Redis客户端
      redisClient = new Redis(redisConfig);
      
      // 发布者客户端
      redisPublisher = new Redis({
        ...redisConfig,
        keyPrefix: redisConfig.keyPrefix + 'pub:'
      });
      
      // 订阅者客户端
      redisSubscriber = new Redis({
        ...redisConfig,
        keyPrefix: redisConfig.keyPrefix + 'sub:'
      });

      // 等待连接建立，设置超时
      await Promise.race([
        Promise.all([
          redisClient.connect(),
          redisPublisher.connect(),
          redisSubscriber.connect()
        ]),
        new Promise((_, reject) => 
          setTimeout(() => reject(new Error('Redis连接超时')), 5000)
        )
      ]);

      logger.info('Redis连接成功', {
        host: redisConfig.host,
        port: redisConfig.port,
        db: redisConfig.db,
        category: 'redis'
      });

      return { redisClient, redisPublisher, redisSubscriber };
    } catch (redisError) {
      logger.warn('Redis连接失败，使用内存存储作为fallback', {
        error: redisError.message,
        category: 'redis'
      });

      // 关闭可能已经创建的连接
      if (redisClient) {
        try { await redisClient.disconnect(); } catch (e) {}
      }
      if (redisPublisher) {
        try { await redisPublisher.disconnect(); } catch (e) {}
      }
      if (redisSubscriber) {
        try { await redisSubscriber.disconnect(); } catch (e) {}
      }

      // 使用内存存储作为fallback
      const memoryStore = new Map();
      redisClient = {
        get: async (key) => memoryStore.get(key) || null,
        set: async (key, value) => { memoryStore.set(key, value); return 'OK'; },
        setex: async (key, ttl, value) => { memoryStore.set(key, value); return 'OK'; },
        del: async (key) => { memoryStore.delete(key); return 1; },
        exists: async (key) => memoryStore.has(key) ? 1 : 0,
        expire: async (key, ttl) => 'OK',
        ttl: async (key) => -1,
        keys: async (pattern) => Array.from(memoryStore.keys()),
        flushdb: async () => { memoryStore.clear(); return 'OK'; },
        publish: async (channel, message) => 0,
        subscribe: async (channel) => {},
        unsubscribe: async (channel) => {},
        on: (event, callback) => {},
        disconnect: async () => {}
      };

      redisPublisher = { ...redisClient };
      redisSubscriber = { ...redisClient };

      logger.info('内存存储初始化完成', { category: 'redis' });
      return { redisClient, redisPublisher, redisSubscriber };
    }
  } catch (error) {
    logger.error('Redis初始化失败', {
      error: error.message,
      stack: error.stack,
      category: 'redis'
    });
    throw error;
  }
};

// 设置Redis事件监听
const setupRedisEventListeners = () => {
  const clients = [
    { client: redisClient, name: 'main' },
    { client: redisPublisher, name: 'publisher' },
    { client: redisSubscriber, name: 'subscriber' }
  ];

  clients.forEach(({ client, name }) => {
    if (!client) return;

    // 连接成功
    client.on('connect', () => {
      logger.info(`Redis ${name} 客户端连接成功`, {
        clientName: name,
        category: 'redis'
      });
    });

    // 准备就绪
    client.on('ready', () => {
      logger.info(`Redis ${name} 客户端准备就绪`, {
        clientName: name,
        category: 'redis'
      });
    });

    // 连接错误
    client.on('error', (error) => {
      logger.error(`Redis ${name} 客户端错误`, {
        clientName: name,
        error: error.message,
        stack: error.stack,
        category: 'redis'
      });
    });

    // 连接关闭
    client.on('close', () => {
      logger.warn(`Redis ${name} 客户端连接关闭`, {
        clientName: name,
        category: 'redis'
      });
    });

    // 重连
    client.on('reconnecting', (ms) => {
      logger.info(`Redis ${name} 客户端重连中`, {
        clientName: name,
        delay: ms,
        category: 'redis'
      });
    });

    // 连接结束
    client.on('end', () => {
      logger.info(`Redis ${name} 客户端连接结束`, {
        clientName: name,
        category: 'redis'
      });
    });
  });
};

// 关闭Redis连接
const closeRedisConnection = async () => {
  try {
    logger.info('正在关闭Redis连接...', {
      category: 'redis'
    });

    const closePromises = [];
    
    if (redisClient) {
      closePromises.push(redisClient.quit());
    }
    
    if (redisPublisher) {
      closePromises.push(redisPublisher.quit());
    }
    
    if (redisSubscriber) {
      closePromises.push(redisSubscriber.quit());
    }

    await Promise.all(closePromises);

    logger.info('Redis连接已关闭', {
      category: 'redis'
    });
  } catch (error) {
    logger.error('关闭Redis连接时发生错误', {
      error: error.message,
      stack: error.stack,
      category: 'redis'
    });
    throw error;
  }
};

// Redis健康检查
const checkRedisHealth = async () => {
  try {
    if (!redisClient) {
      return {
        status: 'unhealthy',
        error: 'Redis客户端未初始化'
      };
    }

    const startTime = Date.now();
    const result = await redisClient.ping();
    const responseTime = Date.now() - startTime;

    return {
      status: result === 'PONG' ? 'healthy' : 'unhealthy',
      responseTime,
      connected: redisClient.status === 'ready',
      host: redisConfig.host,
      port: redisConfig.port,
      db: redisConfig.db
    };
  } catch (error) {
    logger.error('Redis健康检查失败', {
      error: error.message,
      category: 'redis'
    });
    
    return {
      status: 'unhealthy',
      error: error.message,
      connected: false
    };
  }
};

// 获取Redis信息
const getRedisInfo = async () => {
  try {
    if (!redisClient) {
      throw new Error('Redis客户端未初始化');
    }

    const info = await redisClient.info();
    const memory = await redisClient.info('memory');
    const stats = await redisClient.info('stats');

    return {
      server: parseRedisInfo(info, 'Server'),
      memory: parseRedisInfo(memory, 'Memory'),
      stats: parseRedisInfo(stats, 'Stats'),
      connected_clients: await redisClient.info('clients')
    };
  } catch (error) {
    logger.error('获取Redis信息失败', {
      error: error.message,
      category: 'redis'
    });
    throw error;
  }
};

// 解析Redis信息
const parseRedisInfo = (info, section) => {
  const lines = info.split('\r\n');
  const result = {};
  let inSection = false;

  for (const line of lines) {
    if (line.startsWith(`# ${section}`)) {
      inSection = true;
      continue;
    }
    
    if (line.startsWith('#') && inSection) {
      break;
    }
    
    if (inSection && line.includes(':')) {
      const [key, value] = line.split(':');
      result[key] = isNaN(value) ? value : Number(value);
    }
  }

  return result;
};

// Redis缓存工具类
class RedisCache {
  constructor(client) {
    this.client = client;
  }

  // 设置缓存
  async set(key, value, ttl = 3600) {
    try {
      const serializedValue = JSON.stringify(value);
      if (ttl > 0) {
        await this.client.setex(key, ttl, serializedValue);
      } else {
        await this.client.set(key, serializedValue);
      }
      
      logger.redis('SET', key, { ttl });
    } catch (error) {
      logger.error('Redis SET操作失败', {
        key,
        error: error.message,
        category: 'redis'
      });
      throw error;
    }
  }

  // 获取缓存
  async get(key) {
    try {
      const value = await this.client.get(key);
      if (value === null) {
        return null;
      }
      
      logger.redis('GET', key);
      return JSON.parse(value);
    } catch (error) {
      logger.error('Redis GET操作失败', {
        key,
        error: error.message,
        category: 'redis'
      });
      throw error;
    }
  }

  // 删除缓存
  async del(key) {
    try {
      const result = await this.client.del(key);
      logger.redis('DEL', key, { deleted: result });
      return result;
    } catch (error) {
      logger.error('Redis DEL操作失败', {
        key,
        error: error.message,
        category: 'redis'
      });
      throw error;
    }
  }

  // 检查键是否存在
  async exists(key) {
    try {
      const result = await this.client.exists(key);
      return result === 1;
    } catch (error) {
      logger.error('Redis EXISTS操作失败', {
        key,
        error: error.message,
        category: 'redis'
      });
      throw error;
    }
  }

  // 设置过期时间
  async expire(key, ttl) {
    try {
      const result = await this.client.expire(key, ttl);
      logger.redis('EXPIRE', key, { ttl, success: result === 1 });
      return result === 1;
    } catch (error) {
      logger.error('Redis EXPIRE操作失败', {
        key,
        ttl,
        error: error.message,
        category: 'redis'
      });
      throw error;
    }
  }

  // 获取剩余过期时间
  async ttl(key) {
    try {
      return await this.client.ttl(key);
    } catch (error) {
      logger.error('Redis TTL操作失败', {
        key,
        error: error.message,
        category: 'redis'
      });
      throw error;
    }
  }

  // 批量获取
  async mget(keys) {
    try {
      const values = await this.client.mget(keys);
      return values.map(value => value ? JSON.parse(value) : null);
    } catch (error) {
      logger.error('Redis MGET操作失败', {
        keys,
        error: error.message,
        category: 'redis'
      });
      throw error;
    }
  }

  // 批量设置
  async mset(keyValuePairs, ttl = 3600) {
    try {
      const pipeline = this.client.pipeline();
      
      for (const [key, value] of Object.entries(keyValuePairs)) {
        const serializedValue = JSON.stringify(value);
        if (ttl > 0) {
          pipeline.setex(key, ttl, serializedValue);
        } else {
          pipeline.set(key, serializedValue);
        }
      }
      
      await pipeline.exec();
      logger.redis('MSET', Object.keys(keyValuePairs), { count: Object.keys(keyValuePairs).length, ttl });
    } catch (error) {
      logger.error('Redis MSET操作失败', {
        keys: Object.keys(keyValuePairs),
        error: error.message,
        category: 'redis'
      });
      throw error;
    }
  }
}

module.exports = {
  connectRedis,
  setupRedisEventListeners,
  closeRedisConnection,
  checkRedisHealth,
  getRedisInfo,
  RedisCache,
  getRedisClient: () => redisClient,
  getRedisPublisher: () => redisPublisher,
  getRedisSubscriber: () => redisSubscriber
};