# NBA2K队友搜索器 - 部署指南

## 概述

本文档详细说明了NBA2K队友搜索器聊天服务的部署流程，包括开发环境、测试环境和生产环境的配置。

## 系统要求

### 最低配置

- **CPU**: 2核心
- **内存**: 4GB RAM
- **存储**: 20GB 可用空间
- **网络**: 100Mbps 带宽

### 推荐配置（生产环境）

- **CPU**: 4核心或更多
- **内存**: 8GB RAM或更多
- **存储**: 100GB SSD
- **网络**: 1Gbps 带宽

### 软件依赖

- **Node.js**: 18.x 或更高版本
- **Docker**: 20.x 或更高版本
- **Docker Compose**: 2.x 或更高版本
- **Git**: 2.x 或更高版本

## 环境准备

### 1. 安装Docker和Docker Compose

#### Ubuntu/Debian

```bash
# 更新包索引
sudo apt update

# 安装Docker
curl -fsSL https://get.docker.com -o get-docker.sh
sudo sh get-docker.sh

# 安装Docker Compose
sudo curl -L "https://github.com/docker/compose/releases/latest/download/docker-compose-$(uname -s)-$(uname -m)" -o /usr/local/bin/docker-compose
sudo chmod +x /usr/local/bin/docker-compose

# 将用户添加到docker组
sudo usermod -aG docker $USER
```

#### CentOS/RHEL

```bash
# 安装Docker
sudo yum install -y yum-utils
sudo yum-config-manager --add-repo https://download.docker.com/linux/centos/docker-ce.repo
sudo yum install -y docker-ce docker-ce-cli containerd.io

# 启动Docker服务
sudo systemctl start docker
sudo systemctl enable docker

# 安装Docker Compose
sudo curl -L "https://github.com/docker/compose/releases/latest/download/docker-compose-$(uname -s)-$(uname -m)" -o /usr/local/bin/docker-compose
sudo chmod +x /usr/local/bin/docker-compose
```

### 2. 克隆项目

```bash
git clone https://github.com/your-org/nba2k-teammates-searcher.git
cd nba2k-teammates-searcher
```

### 3. 环境配置

#### 创建环境变量文件

```bash
# 复制环境变量模板
cp .env.example .env

# 编辑环境变量
nano .env
```

#### 环境变量说明

```bash
# 应用配置
NODE_ENV=production
PORT=3000
APP_NAME=NBA2K队友搜索器
APP_VERSION=1.0.0

# 数据库配置
MONGODB_URI=mongodb://mongodb:27017/nba2k_teammates
MONGODB_DB_NAME=nba2k_teammates

# Redis配置
REDIS_URL=redis://redis:6379
REDIS_PASSWORD=your_redis_password

# JWT配置
JWT_SECRET=your_super_secret_jwt_key_here
JWT_EXPIRES_IN=7d
JWT_REFRESH_EXPIRES_IN=30d

# 文件上传配置
UPLOAD_MAX_SIZE=10485760
UPLOAD_ALLOWED_TYPES=image/jpeg,image/png,image/gif,application/pdf
UPLOAD_DEST=./uploads
CDN_BASE_URL=https://cdn.yourdomain.com

# 邮件配置
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your-email@gmail.com
SMTP_PASS=your-app-password
FROM_EMAIL=noreply@yourdomain.com

# 外部服务配置
STEAM_API_KEY=your_steam_api_key
NBA2K_API_KEY=your_nba2k_api_key

# 安全配置
CORS_ORIGIN=https://yourdomain.com
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX_REQUESTS=100

# 监控配置
SENTRY_DSN=your_sentry_dsn
LOG_LEVEL=info

# SSL配置（生产环境）
SSL_CERT_PATH=/etc/ssl/certs/yourdomain.com.crt
SSL_KEY_PATH=/etc/ssl/private/yourdomain.com.key
```

## 部署方式

### 方式一：Docker Compose（推荐）

#### 1. 使用预配置的Docker Compose

```bash
# 开发环境
docker-compose -f docker-compose.dev.yml up -d

# 测试环境
docker-compose -f docker-compose.test.yml up -d

# 生产环境
docker-compose -f docker-compose.prod.yml up -d
```

#### 2. 检查服务状态

```bash
# 查看所有服务状态
docker-compose ps

# 查看服务日志
docker-compose logs -f chat-service

# 查看特定服务日志
docker-compose logs -f mongodb
```

#### 3. 服务管理

```bash
# 停止所有服务
docker-compose down

# 重启特定服务
docker-compose restart chat-service

# 更新服务
docker-compose pull
docker-compose up -d
```

### 方式二：手动部署

#### 1. 安装依赖

```bash
cd chat-service
npm install --production
```

#### 2. 构建应用

```bash
npm run build
```

#### 3. 启动服务

```bash
# 使用PM2管理进程
npm install -g pm2
pm2 start ecosystem.config.js --env production

# 或直接启动
npm start
```

### 方式三：Kubernetes部署

#### 1. 创建命名空间

```bash
kubectl create namespace nba2k-teammates
```

#### 2. 应用配置

```bash
# 应用ConfigMap和Secret
kubectl apply -f k8s/configmap.yaml
kubectl apply -f k8s/secrets.yaml

# 部署数据库
kubectl apply -f k8s/mongodb.yaml
kubectl apply -f k8s/redis.yaml

# 部署应用
kubectl apply -f k8s/chat-service.yaml

# 配置Ingress
kubectl apply -f k8s/ingress.yaml
```

#### 3. 检查部署状态

```bash
# 查看Pod状态
kubectl get pods -n nba2k-teammates

# 查看服务状态
kubectl get services -n nba2k-teammates

# 查看日志
kubectl logs -f deployment/chat-service -n nba2k-teammates
```

## SSL证书配置

### 1. 使用Let's Encrypt（推荐）

```bash
# 运行SSL证书生成脚本
chmod +x deployment/ssl/generate-ssl.sh
./deployment/ssl/generate-ssl.sh yourdomain.com

# 设置自动续期
crontab -e
# 添加以下行：
# 0 3 * * * /path/to/project/deployment/ssl/generate-ssl.sh yourdomain.com --renew
```

### 2. 使用自签名证书（开发环境）

```bash
# 生成自签名证书
./deployment/ssl/generate-ssl.sh yourdomain.com --self-signed
```

### 3. 使用现有证书

```bash
# 将证书文件复制到指定位置
cp your-cert.crt /etc/ssl/certs/yourdomain.com.crt
cp your-key.key /etc/ssl/private/yourdomain.com.key

# 设置正确的权限
chmod 644 /etc/ssl/certs/yourdomain.com.crt
chmod 600 /etc/ssl/private/yourdomain.com.key
```

## 数据库初始化

### 1. MongoDB初始化

```bash
# 连接到MongoDB容器
docker exec -it nba2k-teammates-mongodb mongo

# 创建数据库和用户
use nba2k_teammates
db.createUser({
  user: "app_user",
  pwd: "your_password",
  roles: [
    { role: "readWrite", db: "nba2k_teammates" }
  ]
})

# 创建索引
db.users.createIndex({ "username": 1 }, { unique: true })
db.users.createIndex({ "email": 1 }, { unique: true })
db.rooms.createIndex({ "gameMode": 1, "status": 1 })
db.messages.createIndex({ "roomId": 1, "timestamp": -1 })
```

### 2. 数据迁移

```bash
# 运行数据迁移脚本
npm run migrate

# 或使用Docker
docker-compose exec chat-service npm run migrate
```

## 监控配置

### 1. Prometheus配置

```bash
# 启动监控服务
docker-compose -f docker-compose.monitoring.yml up -d

# 访问Prometheus
# http://your-domain:9090
```

### 2. Grafana配置

```bash
# 访问Grafana
# http://your-domain:3001
# 默认用户名/密码: admin/admin

# 导入预配置的仪表板
# 在Grafana中导入 deployment/monitoring/grafana/dashboards/ 目录下的JSON文件
```

### 3. 日志配置

```bash
# 查看应用日志
docker-compose logs -f chat-service

# 查看Nginx日志
docker-compose logs -f nginx

# 使用ELK Stack（可选）
docker-compose -f docker-compose.logging.yml up -d
```

## 备份和恢复

### 1. 自动备份

```bash
# 设置定时备份
chmod +x deployment/scripts/backup.sh

# 添加到crontab
crontab -e
# 添加以下行（每天凌晨2点备份）：
# 0 2 * * * /path/to/project/deployment/scripts/backup.sh --all
```

### 2. 手动备份

```bash
# 备份MongoDB
./deployment/scripts/backup.sh --mongodb

# 备份Redis
./deployment/scripts/backup.sh --redis

# 备份文件
./deployment/scripts/backup.sh --files

# 完整备份
./deployment/scripts/backup.sh --all
```

### 3. 数据恢复

```bash
# 恢复MongoDB
mongorestore --uri="mongodb://localhost:27017/nba2k_teammates" /path/to/backup/mongodb/

# 恢复Redis
redis-cli --rdb /path/to/backup/redis/dump.rdb

# 恢复文件
tar -xzf /path/to/backup/files/files-backup-20240101.tar.gz -C /path/to/restore/
```

## 性能优化

### 1. 应用层优化

```bash
# 启用集群模式
NODE_ENV=production PM2_INSTANCES=max pm2 start ecosystem.config.js

# 配置缓存
# 在.env中设置Redis缓存配置
CACHE_TTL=3600
CACHE_MAX_SIZE=1000
```

### 2. 数据库优化

```javascript
// MongoDB连接池配置
const mongoOptions = {
  maxPoolSize: 10,
  serverSelectionTimeoutMS: 5000,
  socketTimeoutMS: 45000,
  bufferMaxEntries: 0,
  bufferCommands: false
};
```

### 3. Nginx优化

```nginx
# 在nginx.conf中添加性能优化配置
worker_processes auto;
worker_connections 1024;

# 启用gzip压缩
gzip on;
gzip_vary on;
gzip_min_length 1024;
gzip_types text/plain text/css application/json application/javascript;

# 设置缓存
location ~* \.(jpg|jpeg|png|gif|ico|css|js)$ {
    expires 1y;
    add_header Cache-Control "public, immutable";
}
```

## 安全配置

### 1. 防火墙配置

```bash
# Ubuntu/Debian
sudo ufw enable
sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp

# CentOS/RHEL
sudo firewall-cmd --permanent --add-service=ssh
sudo firewall-cmd --permanent --add-service=http
sudo firewall-cmd --permanent --add-service=https
sudo firewall-cmd --reload
```

### 2. 安全头配置

```nginx
# 在Nginx配置中添加安全头
add_header X-Frame-Options "SAMEORIGIN" always;
add_header X-Content-Type-Options "nosniff" always;
add_header X-XSS-Protection "1; mode=block" always;
add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
```

### 3. 限制访问

```nginx
# 限制API访问频率
limit_req_zone $binary_remote_addr zone=api:10m rate=10r/s;
limit_req zone=api burst=20 nodelay;

# 限制上传大小
client_max_body_size 10M;
```

## 故障排除

### 1. 常见问题

#### 服务无法启动

```bash
# 检查端口占用
netstat -tlnp | grep :3000

# 检查Docker服务
sudo systemctl status docker

# 查看详细错误日志
docker-compose logs chat-service
```

#### 数据库连接失败

```bash
# 检查MongoDB状态
docker-compose exec mongodb mongo --eval "db.adminCommand('ismaster')"

# 检查网络连接
docker-compose exec chat-service ping mongodb
```

#### 内存不足

```bash
# 检查内存使用
free -h
docker stats

# 清理Docker资源
docker system prune -a
```

### 2. 日志分析

```bash
# 查看应用错误日志
docker-compose logs chat-service | grep ERROR

# 查看访问日志
docker-compose logs nginx | grep "GET\|POST"

# 实时监控日志
tail -f /var/log/nba2k-teammates/app.log
```

### 3. 性能诊断

```bash
# 检查CPU使用率
top -p $(pgrep -f "node.*chat-service")

# 检查内存使用
ps aux | grep node

# 检查网络连接
netstat -an | grep :3000
```

## 更新和维护

### 1. 应用更新

```bash
# 拉取最新代码
git pull origin main

# 重新构建镜像
docker-compose build chat-service

# 滚动更新
docker-compose up -d chat-service
```

### 2. 数据库维护

```bash
# MongoDB维护
docker-compose exec mongodb mongo --eval "db.runCommand({compact: 'messages'})"

# Redis维护
docker-compose exec redis redis-cli BGREWRITEAOF
```

### 3. 清理任务

```bash
# 清理旧的Docker镜像
docker image prune -a

# 清理日志文件
find /var/log/nba2k-teammates -name "*.log" -mtime +30 -delete

# 清理临时文件
find /tmp -name "nba2k-*" -mtime +7 -delete
```

## 监控和告警

### 1. 健康检查

```bash
# 应用健康检查
curl -f http://localhost:3000/api/health || exit 1

# 数据库健康检查
docker-compose exec mongodb mongo --eval "db.adminCommand('ping')"
```

### 2. 告警配置

```yaml
# Prometheus告警规则示例
groups:
  - name: nba2k-teammates
    rules:
      - alert: HighErrorRate
        expr: rate(http_requests_total{status=~"5.."}[5m]) > 0.1
        for: 5m
        labels:
          severity: critical
        annotations:
          summary: "High error rate detected"
```

### 3. 监控指标

- **应用指标**: 响应时间、错误率、吞吐量
- **系统指标**: CPU、内存、磁盘、网络
- **业务指标**: 活跃用户数、房间数、消息数

## 扩展部署

### 1. 水平扩展

```yaml
# docker-compose.scale.yml
version: '3.8'
services:
  chat-service:
    deploy:
      replicas: 3
    ports:
      - "3000-3002:3000"
```

### 2. 负载均衡

```nginx
# Nginx负载均衡配置
upstream chat_backend {
    server chat-service-1:3000;
    server chat-service-2:3000;
    server chat-service-3:3000;
}

server {
    location /api {
        proxy_pass http://chat_backend;
    }
}
```

### 3. 数据库集群

```yaml
# MongoDB副本集配置
version: '3.8'
services:
  mongodb-primary:
    image: mongo:5.0
    command: mongod --replSet rs0 --bind_ip_all
  
  mongodb-secondary:
    image: mongo:5.0
    command: mongod --replSet rs0 --bind_ip_all
```

---

## 联系支持

如需部署支持，请联系：
- 邮箱: devops@nba2k-teammates.com
- 文档: https://docs.nba2k-teammates.com/deployment
- 技术支持: https://support.nba2k-teammates.com