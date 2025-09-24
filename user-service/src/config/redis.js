const { createClient } = require('redis');
const logger = require('../utils/logger');

let redisClient = null;

const connectRedis = async () => {
  try {
    const redisURL = process.env.REDIS_URL || 'redis://localhost:6379';
    
    redisClient = createClient({
      url: redisURL,
      password: process.env.REDIS_PASSWORD,
      socket: {
        connectTimeout: 5000,
        lazyConnect: true,
      },
      retry_strategy: (options) => {
        if (options.error && options.error.code === 'ECONNREFUSED') {
          logger.error('Redis服务器拒绝连接');
          return new Error('Redis服务器拒绝连接');
        }
        if (options.total_retry_time > 1000 * 60 * 60) {
          logger.error('Redis重试时间超过1小时，停止重试');
          return new Error('重试时间过长');
        }
        if (options.attempt > 10) {
          logger.error('Redis重试次数超过10次，停止重试');
          return undefined;
        }
        // 重试间隔：min(尝试次数 * 100, 3000)毫秒
        return Math.min(options.attempt * 100, 3000);
      }
    });

    // 错误处理
    redisClient.on('error', (err) => {
      logger.error('Redis连接错误:', err);
    });

    redisClient.on('connect', () => {
      logger.info('Redis连接成功');
    });

    redisClient.on('ready', () => {
      logger.info('Redis准备就绪');
    });

    redisClient.on('end', () => {
      logger.warn('Redis连接结束');
    });

    redisClient.on('reconnecting', () => {
      logger.info('Redis重新连接中...');
    });

    // 连接Redis
    await redisClient.connect();
    
    // 测试连接
    await redisClient.ping();
    logger.info('Redis连接测试成功');

    // 优雅关闭
    process.on('SIGINT', async () => {
      if (redisClient) {
        await redisClient.quit();
        logger.info('Redis连接已关闭');
      }
    });

  } catch (error) {
    logger.error('Redis连接失败:', error);
    // 不退出进程，允许应用在没有Redis的情况下运行
  }
};

// Redis操作封装
const redisOperations = {
  // 设置键值对
  async set(key, value, expireInSeconds = null) {
    try {
      if (!redisClient || !redisClient.isOpen) {
        logger.warn('Redis未连接，跳过set操作');
        return false;
      }
      
      const serializedValue = JSON.stringify(value);
      if (expireInSeconds) {
        await redisClient.setEx(key, expireInSeconds, serializedValue);
      } else {
        await redisClient.set(key, serializedValue);
      }
      return true;
    } catch (error) {
      logger.error('Redis set操作失败:', error);
      return false;
    }
  },

  // 获取值
  async get(key) {
    try {
      if (!redisClient || !redisClient.isOpen) {
        logger.warn('Redis未连接，跳过get操作');
        return null;
      }
      
      const value = await redisClient.get(key);
      return value ? JSON.parse(value) : null;
    } catch (error) {
      logger.error('Redis get操作失败:', error);
      return null;
    }
  },

  // 删除键
  async del(key) {
    try {
      if (!redisClient || !redisClient.isOpen) {
        logger.warn('Redis未连接，跳过del操作');
        return false;
      }
      
      await redisClient.del(key);
      return true;
    } catch (error) {
      logger.error('Redis del操作失败:', error);
      return false;
    }
  },

  // 检查键是否存在
  async exists(key) {
    try {
      if (!redisClient || !redisClient.isOpen) {
        logger.warn('Redis未连接，跳过exists操作');
        return false;
      }
      
      const result = await redisClient.exists(key);
      return result === 1;
    } catch (error) {
      logger.error('Redis exists操作失败:', error);
      return false;
    }
  },

  // 设置过期时间
  async expire(key, seconds) {
    try {
      if (!redisClient || !redisClient.isOpen) {
        logger.warn('Redis未连接，跳过expire操作');
        return false;
      }
      
      await redisClient.expire(key, seconds);
      return true;
    } catch (error) {
      logger.error('Redis expire操作失败:', error);
      return false;
    }
  },

  // 获取客户端实例
  getClient() {
    return redisClient;
  }
};

module.exports = {
  connectRedis,
  redis: redisOperations
};