const Redis = require('ioredis');
const logger = require('../utils/logger');

class RedisClient {
  constructor() {
    this.client = null;
    this.isConnected = false;
    this.reconnectAttempts = 0;
    this.maxReconnectAttempts = 10;
  }

  /**
   * 连接到Redis服务器
   */
  async connect() {
    try {
      const redisConfig = {
        host: process.env.REDIS_HOST || 'localhost',
        port: parseInt(process.env.REDIS_PORT) || 6379,
        password: process.env.REDIS_PASSWORD || undefined,
        db: parseInt(process.env.REDIS_DB) || 0,
        retryDelayOnFailover: 100,
        maxRetriesPerRequest: 1,
        lazyConnect: true,
        connectTimeout: 5000,
        commandTimeout: 5000
      };

      // 如果Redis服务不可用，使用内存存储作为fallback
      try {
        this.client = new Redis(redisConfig);

        // 设置事件监听器
        this.setupEventListeners();

        // 连接到Redis
        await this.client.connect();

        logger.info('Connected to Redis successfully', {
          host: redisConfig.host,
          port: redisConfig.port,
          db: redisConfig.db
        });
      } catch (redisError) {
        logger.warn('Redis connection failed, using memory fallback', {
          error: redisError.message
        });
        
        // 关闭Redis连接
        if (this.client && typeof this.client.disconnect === 'function') {
          try {
            await this.client.disconnect();
          } catch (e) {
            // 忽略断开连接时的错误
          }
        }
        
        // 使用内存存储作为fallback
        this.client = new Map();
        this.isConnected = true;
        return;
      }

    } catch (error) {
      logger.error('Failed to connect to Redis', { 
        error: error.message,
        stack: error.stack 
      });
      
      // 使用内存存储作为fallback
      this.client = new Map();
      this.isConnected = true;
    }
  }

  /**
   * 设置Redis连接事件监听器
   */
  setupEventListeners() {
    // 如果使用内存存储，跳过事件监听器设置
    if (this.client instanceof Map) {
      return;
    }

    this.client.on('connect', () => {
      logger.info('Redis client connected');
      this.isConnected = true;
      this.reconnectAttempts = 0;
    });

    this.client.on('ready', () => {
      logger.info('Redis client ready');
      this.isConnected = true;
    });

    this.client.on('error', (error) => {
      logger.error('Redis client error', { error: error.message });
      this.isConnected = false;
    });

    this.client.on('close', () => {
      logger.warn('Redis client connection closed');
      this.isConnected = false;
    });

    this.client.on('reconnecting', (delay) => {
      this.reconnectAttempts++;
      logger.info('Redis client reconnecting', { 
        attempt: this.reconnectAttempts,
        delay 
      });

      if (this.reconnectAttempts >= this.maxReconnectAttempts) {
        logger.error('Max Redis reconnection attempts reached');
        this.client.disconnect();
      }
    });

    this.client.on('end', () => {
      logger.info('Redis client connection ended');
      this.isConnected = false;
    });

    // 处理应用程序终止
    process.on('SIGINT', this.gracefulClose.bind(this));
    process.on('SIGTERM', this.gracefulClose.bind(this));
  }

  /**
   * 优雅关闭Redis连接
   */
  async gracefulClose() {
    try {
      if (this.client && !(this.client instanceof Map)) {
        await this.client.quit();
        logger.info('Redis connection closed through app termination');
        this.isConnected = false;
      }
    } catch (error) {
      logger.error('Error closing Redis connection', { error: error.message });
    }
  }

  /**
   * 检查Redis连接状态
   */
  isHealthy() {
    if (this.client instanceof Map) {
      return this.isConnected;
    }
    return this.isConnected && this.client && this.client.status === 'ready';
  }

  /**
   * 获取Redis连接信息
   */
  getConnectionInfo() {
    if (!this.client) {
      return null;
    }

    if (this.client instanceof Map) {
      return {
        status: 'memory-fallback',
        isConnected: this.isConnected,
        type: 'memory'
      };
    }

    return {
      status: this.client.status,
      isConnected: this.isConnected,
      reconnectAttempts: this.reconnectAttempts
    };
  }

  // Redis操作方法封装

  /**
   * 设置键值对
   */
  async set(key, value, ttl = null) {
    try {
      if (this.client instanceof Map) {
        // 内存存储实现
        this.client.set(key, { value: JSON.stringify(value), expiry: ttl ? Date.now() + ttl * 1000 : null });
        return 'OK';
      }
      
      if (ttl) {
        return await this.client.setex(key, ttl, JSON.stringify(value));
      }
      return await this.client.set(key, JSON.stringify(value));
    } catch (error) {
      logger.error('Redis SET error', { error: error.message, key });
      throw error;
    }
  }

  /**
   * 获取键值
   */
  async get(key) {
    try {
      if (this.client instanceof Map) {
        // 内存存储实现
        const item = this.client.get(key);
        if (!item) return null;
        if (item.expiry && Date.now() > item.expiry) {
          this.client.delete(key);
          return null;
        }
        return JSON.parse(item.value);
      }
      
      const value = await this.client.get(key);
      return value ? JSON.parse(value) : null;
    } catch (error) {
      logger.error('Redis GET error', { error: error.message, key });
      throw error;
    }
  }

  /**
   * 删除键
   */
  async del(key) {
    try {
      if (this.client instanceof Map) {
        return this.client.delete(key) ? 1 : 0;
      }
      
      return await this.client.del(key);
    } catch (error) {
      logger.error('Redis DEL error', { error: error.message, key });
      throw error;
    }
  }

  /**
   * 检查键是否存在
   */
  async exists(key) {
    try {
      if (this.client instanceof Map) {
        const item = this.client.get(key);
        if (!item) return 0;
        if (item.expiry && Date.now() > item.expiry) {
          this.client.delete(key);
          return 0;
        }
        return 1;
      }
      
      return await this.client.exists(key);
    } catch (error) {
      logger.error('Redis EXISTS error', { error: error.message, key });
      throw error;
    }
  }

  /**
   * 设置键的过期时间
   */
  async expire(key, seconds) {
    try {
      if (this.client instanceof Map) {
        const item = this.client.get(key);
        if (!item) return 0;
        item.expiry = Date.now() + seconds * 1000;
        return 1;
      }
      
      return await this.client.expire(key, seconds);
    } catch (error) {
      logger.error('Redis EXPIRE error', { error: error.message, key });
      throw error;
    }
  }

  /**
   * 获取键的剩余生存时间
   */
  async ttl(key) {
    try {
      if (this.client instanceof Map) {
        const item = this.client.get(key);
        if (!item) return -2;
        if (!item.expiry) return -1;
        const remaining = Math.floor((item.expiry - Date.now()) / 1000);
        return remaining > 0 ? remaining : -2;
      }
      
      return await this.client.ttl(key);
    } catch (error) {
      logger.error('Redis TTL error', { error: error.message, key });
      throw error;
    }
  }

  // 集合操作

  /**
   * 向集合添加成员
   */
  async sadd(key, ...members) {
    try {
      if (this.client instanceof Map) {
        let item = this.client.get(key);
        if (!item) {
          item = { value: new Set(), expiry: null };
          this.client.set(key, item);
        }
        let added = 0;
        members.forEach(member => {
          if (!item.value.has(member)) {
            item.value.add(member);
            added++;
          }
        });
        return added;
      }
      
      return await this.client.sadd(key, ...members);
    } catch (error) {
      logger.error('Redis SADD error', { error: error.message, key });
      throw error;
    }
  }

  /**
   * 从集合移除成员
   */
  async srem(key, ...members) {
    try {
      if (this.client instanceof Map) {
        const item = this.client.get(key);
        if (!item || !(item.value instanceof Set)) return 0;
        let removed = 0;
        members.forEach(member => {
          if (item.value.delete(member)) {
            removed++;
          }
        });
        return removed;
      }
      
      return await this.client.srem(key, ...members);
    } catch (error) {
      logger.error('Redis SREM error', { error: error.message, key });
      throw error;
    }
  }

  /**
   * 获取集合所有成员
   */
  async smembers(key) {
    try {
      if (this.client instanceof Map) {
        const item = this.client.get(key);
        if (!item || !(item.value instanceof Set)) return [];
        return Array.from(item.value);
      }
      
      return await this.client.smembers(key);
    } catch (error) {
      logger.error('Redis SMEMBERS error', { error: error.message, key });
      throw error;
    }
  }

  /**
   * 获取集合成员数量
   */
  async scard(key) {
    try {
      if (this.client instanceof Map) {
        const item = this.client.get(key);
        if (!item || !(item.value instanceof Set)) return 0;
        return item.value.size;
      }
      
      return await this.client.scard(key);
    } catch (error) {
      logger.error('Redis SCARD error', { error: error.message, key });
      throw error;
    }
  }

  /**
   * 检查成员是否在集合中
   */
  async sismember(key, member) {
    try {
      if (this.client instanceof Map) {
        const item = this.client.get(key);
        if (!item || !(item.value instanceof Set)) return 0;
        return item.value.has(member) ? 1 : 0;
      }
      
      return await this.client.sismember(key, member);
    } catch (error) {
      logger.error('Redis SISMEMBER error', { error: error.message, key });
      throw error;
    }
  }

  // 哈希操作

  /**
   * 设置哈希字段
   */
  async hset(key, field, value) {
    try {
      if (this.client instanceof Map) {
        let item = this.client.get(key);
        if (!item) {
          item = { value: new Map(), expiry: null };
          this.client.set(key, item);
        }
        const isNew = !item.value.has(field);
        item.value.set(field, JSON.stringify(value));
        return isNew ? 1 : 0;
      }
      
      return await this.client.hset(key, field, JSON.stringify(value));
    } catch (error) {
      logger.error('Redis HSET error', { error: error.message, key, field });
      throw error;
    }
  }

  /**
   * 获取哈希字段值
   */
  async hget(key, field) {
    try {
      if (this.client instanceof Map) {
        const item = this.client.get(key);
        if (!item || !(item.value instanceof Map)) return null;
        const value = item.value.get(field);
        return value ? JSON.parse(value) : null;
      }
      
      const value = await this.client.hget(key, field);
      return value ? JSON.parse(value) : null;
    } catch (error) {
      logger.error('Redis HGET error', { error: error.message, key, field });
      throw error;
    }
  }

  /**
   * 获取哈希所有字段和值
   */
  async hgetall(key) {
    try {
      if (this.client instanceof Map) {
        const item = this.client.get(key);
        if (!item || !(item.value instanceof Map)) return {};
        const result = {};
        for (const [field, value] of item.value.entries()) {
          try {
            result[field] = JSON.parse(value);
          } catch {
            result[field] = value;
          }
        }
        return result;
      }
      
      const hash = await this.client.hgetall(key);
      const result = {};
      for (const [field, value] of Object.entries(hash)) {
        try {
          result[field] = JSON.parse(value);
        } catch {
          result[field] = value;
        }
      }
      return result;
    } catch (error) {
      logger.error('Redis HGETALL error', { error: error.message, key });
      throw error;
    }
  }

  /**
   * 删除哈希字段
   */
  async hdel(key, ...fields) {
    try {
      if (this.client instanceof Map) {
        const item = this.client.get(key);
        if (!item || !(item.value instanceof Map)) return 0;
        let deleted = 0;
        fields.forEach(field => {
          if (item.value.delete(field)) {
            deleted++;
          }
        });
        return deleted;
      }
      
      return await this.client.hdel(key, ...fields);
    } catch (error) {
      logger.error('Redis HDEL error', { error: error.message, key, fields });
      throw error;
    }
  }

  // 列表操作

  /**
   * 向列表左侧推入元素
   */
  async lpush(key, ...elements) {
    try {
      if (this.client instanceof Map) {
        let item = this.client.get(key);
        if (!item) {
          item = { value: [], expiry: null };
          this.client.set(key, item);
        }
        const serialized = elements.map(el => JSON.stringify(el));
        item.value.unshift(...serialized);
        return item.value.length;
      }
      
      const serialized = elements.map(el => JSON.stringify(el));
      return await this.client.lpush(key, ...serialized);
    } catch (error) {
      logger.error('Redis LPUSH error', { error: error.message, key });
      throw error;
    }
  }

  /**
   * 从列表右侧弹出元素
   */
  async rpop(key) {
    try {
      if (this.client instanceof Map) {
        const item = this.client.get(key);
        if (!item || !Array.isArray(item.value) || item.value.length === 0) return null;
        const value = item.value.pop();
        return value ? JSON.parse(value) : null;
      }
      
      const value = await this.client.rpop(key);
      return value ? JSON.parse(value) : null;
    } catch (error) {
      logger.error('Redis RPOP error', { error: error.message, key });
      throw error;
    }
  }

  /**
   * 获取列表长度
   */
  async llen(key) {
    try {
      if (this.client instanceof Map) {
        const item = this.client.get(key);
        if (!item || !Array.isArray(item.value)) return 0;
        return item.value.length;
      }
      
      return await this.client.llen(key);
    } catch (error) {
      logger.error('Redis LLEN error', { error: error.message, key });
      throw error;
    }
  }

  /**
   * 获取列表指定范围的元素
   */
  async lrange(key, start, stop) {
    try {
      if (this.client instanceof Map) {
        const item = this.client.get(key);
        if (!item || !Array.isArray(item.value)) return [];
        const slice = item.value.slice(start, stop === -1 ? undefined : stop + 1);
        return slice.map(value => {
          try {
            return JSON.parse(value);
          } catch {
            return value;
          }
        });
      }
      
      const values = await this.client.lrange(key, start, stop);
      return values.map(value => {
        try {
          return JSON.parse(value);
        } catch {
          return value;
        }
      });
    } catch (error) {
      logger.error('Redis LRANGE error', { error: error.message, key });
      throw error;
    }
  }
}

// 创建单例实例
const redisClient = new RedisClient();

module.exports = redisClient;