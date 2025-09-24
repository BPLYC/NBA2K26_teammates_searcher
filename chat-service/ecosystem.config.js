module.exports = {
  apps: [
    {
      name: 'nba2k-chat-service',
      script: 'src/server.js',
      cwd: '/app',
      instances: 'max', // 使用所有CPU核心
      exec_mode: 'cluster', // 集群模式
      
      // 环境变量
      env: {
        NODE_ENV: 'production',
        PORT: 3003,
      },
      
      // 开发环境变量
      env_development: {
        NODE_ENV: 'development',
        PORT: 3003,
        LOG_LEVEL: 'debug',
      },
      
      // 测试环境变量
      env_test: {
        NODE_ENV: 'test',
        PORT: 3003,
        LOG_LEVEL: 'info',
      },
      
      // 预发布环境变量
      env_staging: {
        NODE_ENV: 'staging',
        PORT: 3003,
        LOG_LEVEL: 'info',
      },
      
      // 生产环境变量
      env_production: {
        NODE_ENV: 'production',
        PORT: 3003,
        LOG_LEVEL: 'warn',
      },
      
      // 日志配置
      log_file: 'logs/combined.log',
      out_file: 'logs/out.log',
      error_file: 'logs/error.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      
      // 进程管理
      min_uptime: '10s', // 最小运行时间
      max_restarts: 10, // 最大重启次数
      restart_delay: 4000, // 重启延迟
      
      // 内存管理
      max_memory_restart: '1G', // 内存超过1G时重启
      
      // 监控配置
      watch: false, // 生产环境不监控文件变化
      ignore_watch: [
        'node_modules',
        'logs',
        'uploads',
        'temp',
        '.git',
        '*.log'
      ],
      
      // 自动重启配置
      autorestart: true,
      
      // 进程退出时的行为
      kill_timeout: 5000, // 强制杀死进程的超时时间
      wait_ready: true, // 等待应用准备就绪
      listen_timeout: 3000, // 监听超时时间
      
      // 健康检查
      health_check_grace_period: 3000,
      
      // 集群配置
      instance_var: 'INSTANCE_ID',
      
      // 源码映射
      source_map_support: true,
      
      // 合并日志
      merge_logs: true,
      
      // 时间戳
      time: true,
      
      // 进程标题
      name: 'nba2k-chat-service',
      
      // 用户和组
      // user: 'nodejs',
      // group: 'nodejs',
      
      // 工作目录权限
      // umask: 0o027,
      
      // 自定义启动脚本
      // interpreter: 'node',
      // interpreter_args: '--harmony',
      
      // 环境变量文件
      // env_file: '.env',
      
      // 进程优先级
      // nice: 0,
      
      // CPU亲和性
      // cpu_affinity: 'all',
      
      // 内存限制
      // memory_limit: '1024M',
      
      // 文件描述符限制
      // max_open_files: 65536,
      
      // 核心转储
      // core_dump: false,
      
      // 进程间通信
      // ipc: true,
      
      // 标准输入输出
      // stdio: 'inherit',
      
      // 信号处理
      // signal: 'SIGINT',
      
      // 优雅关闭
      // shutdown_with_message: true,
      
      // 自定义钩子
      // pre_start: 'echo "Starting NBA2K Chat Service..."',
      // post_start: 'echo "NBA2K Chat Service started successfully"',
      // pre_stop: 'echo "Stopping NBA2K Chat Service..."',
      // post_stop: 'echo "NBA2K Chat Service stopped"',
    }
  ],
  
  // 部署配置
  deploy: {
    production: {
      user: 'deploy',
      host: ['your-production-server.com'],
      ref: 'origin/main',
      repo: 'git@github.com:nba2k-team/chat-service.git',
      path: '/var/www/nba2k-chat-service',
      'pre-deploy-local': '',
      'post-deploy': 'npm install && pm2 reload ecosystem.config.js --env production',
      'pre-setup': '',
      'ssh_options': 'StrictHostKeyChecking=no'
    },
    
    staging: {
      user: 'deploy',
      host: ['your-staging-server.com'],
      ref: 'origin/develop',
      repo: 'git@github.com:nba2k-team/chat-service.git',
      path: '/var/www/nba2k-chat-service-staging',
      'pre-deploy-local': '',
      'post-deploy': 'npm install && pm2 reload ecosystem.config.js --env staging',
      'pre-setup': '',
      'ssh_options': 'StrictHostKeyChecking=no'
    }
  }
};