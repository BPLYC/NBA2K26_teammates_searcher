#!/usr/bin/env node

/**
 * 健康检查脚本
 * 用于监控服务状态，可用于Docker健康检查、监控系统等
 */

const http = require('http');
const https = require('https');
const { URL } = require('url');

// 配置
const config = {
  // 服务URL
  serviceUrl: process.env.HEALTH_CHECK_URL || 'http://localhost:3003/health',
  
  // 超时时间（毫秒）
  timeout: parseInt(process.env.HEALTH_CHECK_TIMEOUT) || 5000,
  
  // 重试次数
  retries: parseInt(process.env.HEALTH_CHECK_RETRIES) || 3,
  
  // 重试间隔（毫秒）
  retryDelay: parseInt(process.env.HEALTH_CHECK_RETRY_DELAY) || 1000,
  
  // 详细输出
  verbose: process.env.HEALTH_CHECK_VERBOSE === 'true',
  
  // 检查项目
  checks: {
    http: true,
    database: true,
    redis: true,
    memory: true,
    disk: true
  }
};

/**
 * 日志输出
 */
const logger = {
  info: (message) => {
    if (config.verbose) {
      console.log(`[INFO] ${new Date().toISOString()} - ${message}`);
    }
  },
  
  error: (message) => {
    console.error(`[ERROR] ${new Date().toISOString()} - ${message}`);
  },
  
  success: (message) => {
    console.log(`[SUCCESS] ${new Date().toISOString()} - ${message}`);
  },
  
  warn: (message) => {
    console.warn(`[WARN] ${new Date().toISOString()} - ${message}`);
  }
};

/**
 * HTTP请求工具
 */
function makeRequest(url, options = {}) {
  return new Promise((resolve, reject) => {
    const parsedUrl = new URL(url);
    const client = parsedUrl.protocol === 'https:' ? https : http;
    
    const requestOptions = {
      hostname: parsedUrl.hostname,
      port: parsedUrl.port,
      path: parsedUrl.pathname + parsedUrl.search,
      method: options.method || 'GET',
      timeout: config.timeout,
      headers: {
        'User-Agent': 'NBA2K-HealthCheck/1.0',
        'Accept': 'application/json',
        ...options.headers
      }
    };
    
    const req = client.request(requestOptions, (res) => {
      let data = '';
      
      res.on('data', (chunk) => {
        data += chunk;
      });
      
      res.on('end', () => {
        try {
          const jsonData = JSON.parse(data);
          resolve({
            statusCode: res.statusCode,
            headers: res.headers,
            data: jsonData
          });
        } catch (error) {
          resolve({
            statusCode: res.statusCode,
            headers: res.headers,
            data: data
          });
        }
      });
    });
    
    req.on('error', (error) => {
      reject(error);
    });
    
    req.on('timeout', () => {
      req.destroy();
      reject(new Error(`Request timeout after ${config.timeout}ms`));
    });
    
    if (options.body) {
      req.write(JSON.stringify(options.body));
    }
    
    req.end();
  });
}

/**
 * 延迟函数
 */
function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * 执行健康检查
 */
async function performHealthCheck() {
  logger.info(`Starting health check for ${config.serviceUrl}`);
  
  let lastError = null;
  
  for (let attempt = 1; attempt <= config.retries; attempt++) {
    try {
      logger.info(`Health check attempt ${attempt}/${config.retries}`);
      
      const response = await makeRequest(config.serviceUrl);
      
      if (response.statusCode === 200) {
        const healthData = response.data;
        
        // 检查响应格式
        if (typeof healthData !== 'object' || !healthData.status) {
          throw new Error('Invalid health check response format');
        }
        
        // 检查服务状态
        if (healthData.status !== 'healthy') {
          throw new Error(`Service status is ${healthData.status}`);
        }
        
        // 详细检查
        if (config.checks.database && healthData.checks?.database?.status !== 'healthy') {
          logger.warn('Database check failed');
        }
        
        if (config.checks.redis && healthData.checks?.redis?.status !== 'healthy') {
          logger.warn('Redis check failed');
        }
        
        if (config.checks.memory && healthData.checks?.memory) {
          const memoryUsage = healthData.checks.memory.usage;
          if (memoryUsage > 90) {
            logger.warn(`High memory usage: ${memoryUsage}%`);
          }
        }
        
        if (config.checks.disk && healthData.checks?.disk) {
          const diskUsage = healthData.checks.disk.usage;
          if (diskUsage > 90) {
            logger.warn(`High disk usage: ${diskUsage}%`);
          }
        }
        
        // 成功
        logger.success('Health check passed');
        
        if (config.verbose) {
          console.log('Health check details:');
          console.log(JSON.stringify(healthData, null, 2));
        }
        
        return {
          success: true,
          data: healthData,
          attempt: attempt
        };
        
      } else {
        throw new Error(`HTTP ${response.statusCode}: ${response.data}`);
      }
      
    } catch (error) {
      lastError = error;
      logger.error(`Health check attempt ${attempt} failed: ${error.message}`);
      
      if (attempt < config.retries) {
        logger.info(`Waiting ${config.retryDelay}ms before retry...`);
        await delay(config.retryDelay);
      }
    }
  }
  
  // 所有尝试都失败了
  logger.error(`Health check failed after ${config.retries} attempts`);
  return {
    success: false,
    error: lastError.message,
    attempts: config.retries
  };
}

/**
 * 主函数
 */
async function main() {
  try {
    const result = await performHealthCheck();
    
    if (result.success) {
      process.exit(0);
    } else {
      logger.error(`Final result: ${result.error}`);
      process.exit(1);
    }
    
  } catch (error) {
    logger.error(`Unexpected error: ${error.message}`);
    process.exit(1);
  }
}

/**
 * 信号处理
 */
process.on('SIGINT', () => {
  logger.info('Health check interrupted');
  process.exit(130);
});

process.on('SIGTERM', () => {
  logger.info('Health check terminated');
  process.exit(143);
});

// 未捕获异常处理
process.on('uncaughtException', (error) => {
  logger.error(`Uncaught exception: ${error.message}`);
  process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
  logger.error(`Unhandled rejection at ${promise}: ${reason}`);
  process.exit(1);
});

// 如果直接运行此脚本
if (require.main === module) {
  main();
}

module.exports = {
  performHealthCheck,
  makeRequest,
  config
};