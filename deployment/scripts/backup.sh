#!/bin/bash

# NBA2K队友搜索器 - 数据备份脚本
# 支持MongoDB、Redis、文件系统的自动化备份

set -e

# 配置变量
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$(dirname "$SCRIPT_DIR")")"

# 默认配置
DEFAULT_BACKUP_DIR="/backup"
DEFAULT_RETENTION_DAYS=30
DEFAULT_COMPRESSION="gzip"

# 颜色输出
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# 日志函数
log_info() {
    echo -e "${GREEN}[INFO]${NC} $(date '+%Y-%m-%d %H:%M:%S') $1"
}

log_warn() {
    echo -e "${YELLOW}[WARN]${NC} $(date '+%Y-%m-%d %H:%M:%S') $1"
}

log_error() {
    echo -e "${RED}[ERROR]${NC} $(date '+%Y-%m-%d %H:%M:%S') $1"
}

log_debug() {
    if [ "$DEBUG" = "true" ]; then
        echo -e "${BLUE}[DEBUG]${NC} $(date '+%Y-%m-%d %H:%M:%S') $1"
    fi
}

# 显示帮助信息
show_help() {
    cat << EOF
NBA2K队友搜索器数据备份脚本

用法: $0 [选项] [备份类型]

备份类型:
  all         备份所有数据（默认）
  mongodb     仅备份MongoDB数据库
  redis       仅备份Redis数据
  files       仅备份文件系统
  config      仅备份配置文件

选项:
  -h, --help                    显示帮助信息
  -d, --dir DIR                 指定备份目录 (默认: $DEFAULT_BACKUP_DIR)
  -r, --retention DAYS          备份保留天数 (默认: $DEFAULT_RETENTION_DAYS)
  -c, --compression TYPE        压缩类型 (gzip|bzip2|xz) (默认: $DEFAULT_COMPRESSION)
  -e, --encrypt                 启用备份加密
  -s, --storage TYPE            存储类型 (local|s3|oss) (默认: local)
  --s3-bucket BUCKET           S3存储桶名称
  --s3-region REGION           S3区域
  --oss-bucket BUCKET          阿里云OSS存储桶名称
  --oss-endpoint ENDPOINT      阿里云OSS端点
  --dry-run                    仅显示将要执行的操作
  --debug                      启用调试模式
  --no-cleanup                 不清理旧备份
  --verify                     验证备份完整性

示例:
  $0                                    # 备份所有数据到默认目录
  $0 mongodb -d /custom/backup          # 仅备份MongoDB到指定目录
  $0 all -r 7 -c bzip2                 # 备份所有数据，保留7天，使用bzip2压缩
  $0 --encrypt -s s3 --s3-bucket mybucket  # 加密备份并上传到S3

EOF
}

# 解析命令行参数
parse_arguments() {
    BACKUP_TYPE="all"
    BACKUP_DIR="$DEFAULT_BACKUP_DIR"
    RETENTION_DAYS="$DEFAULT_RETENTION_DAYS"
    COMPRESSION="$DEFAULT_COMPRESSION"
    ENCRYPT=false
    STORAGE_TYPE="local"
    S3_BUCKET=""
    S3_REGION=""
    OSS_BUCKET=""
    OSS_ENDPOINT=""
    DRY_RUN=false
    DEBUG=false
    NO_CLEANUP=false
    VERIFY=false

    while [[ $# -gt 0 ]]; do
        case $1 in
            -h|--help)
                show_help
                exit 0
                ;;
            -d|--dir)
                BACKUP_DIR="$2"
                shift 2
                ;;
            -r|--retention)
                RETENTION_DAYS="$2"
                shift 2
                ;;
            -c|--compression)
                COMPRESSION="$2"
                shift 2
                ;;
            -e|--encrypt)
                ENCRYPT=true
                shift
                ;;
            -s|--storage)
                STORAGE_TYPE="$2"
                shift 2
                ;;
            --s3-bucket)
                S3_BUCKET="$2"
                shift 2
                ;;
            --s3-region)
                S3_REGION="$2"
                shift 2
                ;;
            --oss-bucket)
                OSS_BUCKET="$2"
                shift 2
                ;;
            --oss-endpoint)
                OSS_ENDPOINT="$2"
                shift 2
                ;;
            --dry-run)
                DRY_RUN=true
                shift
                ;;
            --debug)
                DEBUG=true
                shift
                ;;
            --no-cleanup)
                NO_CLEANUP=true
                shift
                ;;
            --verify)
                VERIFY=true
                shift
                ;;
            all|mongodb|redis|files|config)
                BACKUP_TYPE="$1"
                shift
                ;;
            *)
                log_error "未知参数: $1"
                show_help
                exit 1
                ;;
        esac
    done
}

# 执行命令（支持dry-run模式）
execute_command() {
    local cmd="$1"
    log_debug "执行命令: $cmd"
    
    if [ "$DRY_RUN" = "true" ]; then
        echo "[DRY-RUN] $cmd"
        return 0
    else
        eval "$cmd"
        return $?
    fi
}

# 检查依赖
check_dependencies() {
    log_info "检查依赖..."
    
    local missing_deps=()
    
    if ! command -v docker &> /dev/null; then
        missing_deps+=("docker")
    fi
    
    case $COMPRESSION in
        gzip)
            if ! command -v gzip &> /dev/null; then
                missing_deps+=("gzip")
            fi
            ;;
        bzip2)
            if ! command -v bzip2 &> /dev/null; then
                missing_deps+=("bzip2")
            fi
            ;;
        xz)
            if ! command -v xz &> /dev/null; then
                missing_deps+=("xz")
            fi
            ;;
    esac
    
    if [ "$ENCRYPT" = "true" ] && ! command -v gpg &> /dev/null; then
        missing_deps+=("gpg")
    fi
    
    if [ "$STORAGE_TYPE" = "s3" ] && ! command -v aws &> /dev/null; then
        missing_deps+=("awscli")
    fi
    
    if [ "$STORAGE_TYPE" = "oss" ] && ! command -v ossutil &> /dev/null; then
        missing_deps+=("ossutil")
    fi
    
    if [ ${#missing_deps[@]} -gt 0 ]; then
        log_error "缺少依赖: ${missing_deps[*]}"
        exit 1
    fi
    
    log_info "依赖检查通过"
}

# 创建备份目录
create_backup_dir() {
    local timestamp=$(date +%Y%m%d_%H%M%S)
    CURRENT_BACKUP_DIR="$BACKUP_DIR/$timestamp"
    
    log_info "创建备份目录: $CURRENT_BACKUP_DIR"
    execute_command "mkdir -p $CURRENT_BACKUP_DIR"
}

# 备份MongoDB
backup_mongodb() {
    log_info "备份MongoDB数据库..."
    
    local mongodb_backup_dir="$CURRENT_BACKUP_DIR/mongodb"
    execute_command "mkdir -p $mongodb_backup_dir"
    
    # 检查MongoDB容器是否运行
    if ! docker ps | grep -q mongodb; then
        log_warn "MongoDB容器未运行，跳过备份"
        return
    fi
    
    # 执行mongodump
    execute_command "docker exec mongodb mongodump --out /tmp/backup"
    execute_command "docker cp mongodb:/tmp/backup/. $mongodb_backup_dir/"
    execute_command "docker exec mongodb rm -rf /tmp/backup"
    
    # 压缩备份
    local archive_name="mongodb_$(date +%Y%m%d_%H%M%S).tar"
    case $COMPRESSION in
        gzip)
            execute_command "tar -czf $mongodb_backup_dir.tar.gz -C $CURRENT_BACKUP_DIR mongodb"
            archive_name="mongodb_$(date +%Y%m%d_%H%M%S).tar.gz"
            ;;
        bzip2)
            execute_command "tar -cjf $mongodb_backup_dir.tar.bz2 -C $CURRENT_BACKUP_DIR mongodb"
            archive_name="mongodb_$(date +%Y%m%d_%H%M%S).tar.bz2"
            ;;
        xz)
            execute_command "tar -cJf $mongodb_backup_dir.tar.xz -C $CURRENT_BACKUP_DIR mongodb"
            archive_name="mongodb_$(date +%Y%m%d_%H%M%S).tar.xz"
            ;;
    esac
    
    # 删除未压缩的目录
    execute_command "rm -rf $mongodb_backup_dir"
    
    log_info "MongoDB备份完成: $archive_name"
}

# 备份Redis
backup_redis() {
    log_info "备份Redis数据..."
    
    local redis_backup_dir="$CURRENT_BACKUP_DIR/redis"
    execute_command "mkdir -p $redis_backup_dir"
    
    # 检查Redis容器是否运行
    if ! docker ps | grep -q redis; then
        log_warn "Redis容器未运行，跳过备份"
        return
    fi
    
    # 执行BGSAVE
    execute_command "docker exec redis redis-cli BGSAVE"
    
    # 等待备份完成
    while true; do
        if docker exec redis redis-cli LASTSAVE | grep -q "$(docker exec redis redis-cli LASTSAVE)"; then
            break
        fi
        sleep 1
    done
    
    # 复制RDB文件
    execute_command "docker cp redis:/data/dump.rdb $redis_backup_dir/"
    
    # 备份Redis配置
    execute_command "docker exec redis cat /etc/redis/redis.conf > $redis_backup_dir/redis.conf" || true
    
    # 压缩备份
    local archive_name="redis_$(date +%Y%m%d_%H%M%S).tar"
    case $COMPRESSION in
        gzip)
            execute_command "tar -czf $redis_backup_dir.tar.gz -C $CURRENT_BACKUP_DIR redis"
            archive_name="redis_$(date +%Y%m%d_%H%M%S).tar.gz"
            ;;
        bzip2)
            execute_command "tar -cjf $redis_backup_dir.tar.bz2 -C $CURRENT_BACKUP_DIR redis"
            archive_name="redis_$(date +%Y%m%d_%H%M%S).tar.bz2"
            ;;
        xz)
            execute_command "tar -cJf $redis_backup_dir.tar.xz -C $CURRENT_BACKUP_DIR redis"
            archive_name="redis_$(date +%Y%m%d_%H%M%S).tar.xz"
            ;;
    esac
    
    # 删除未压缩的目录
    execute_command "rm -rf $redis_backup_dir"
    
    log_info "Redis备份完成: $archive_name"
}

# 备份文件系统
backup_files() {
    log_info "备份文件系统..."
    
    local files_backup_dir="$CURRENT_BACKUP_DIR/files"
    execute_command "mkdir -p $files_backup_dir"
    
    # 备份上传文件
    if [ -d "/var/www/uploads" ]; then
        log_info "备份上传文件..."
        case $COMPRESSION in
            gzip)
                execute_command "tar -czf $files_backup_dir/uploads.tar.gz -C /var/www uploads"
                ;;
            bzip2)
                execute_command "tar -cjf $files_backup_dir/uploads.tar.bz2 -C /var/www uploads"
                ;;
            xz)
                execute_command "tar -cJf $files_backup_dir/uploads.tar.xz -C /var/www uploads"
                ;;
        esac
    fi
    
    # 备份日志文件
    if [ -d "/var/log/nba2k-teammates" ]; then
        log_info "备份日志文件..."
        case $COMPRESSION in
            gzip)
                execute_command "tar -czf $files_backup_dir/logs.tar.gz -C /var/log nba2k-teammates"
                ;;
            bzip2)
                execute_command "tar -cjf $files_backup_dir/logs.tar.bz2 -C /var/log nba2k-teammates"
                ;;
            xz)
                execute_command "tar -cJf $files_backup_dir/logs.tar.xz -C /var/log nba2k-teammates"
                ;;
        esac
    fi
    
    log_info "文件系统备份完成"
}

# 备份配置文件
backup_config() {
    log_info "备份配置文件..."
    
    local config_backup_dir="$CURRENT_BACKUP_DIR/config"
    execute_command "mkdir -p $config_backup_dir"
    
    # 备份项目配置文件
    if [ -f "$PROJECT_ROOT/.env" ]; then
        execute_command "cp $PROJECT_ROOT/.env $config_backup_dir/"
    fi
    
    if [ -f "$PROJECT_ROOT/docker-compose.yml" ]; then
        execute_command "cp $PROJECT_ROOT/docker-compose.yml $config_backup_dir/"
    fi
    
    # 备份Nginx配置
    if [ -d "/etc/nginx" ]; then
        execute_command "cp -r /etc/nginx $config_backup_dir/"
    fi
    
    # 备份SSL证书
    if [ -d "/etc/nginx/ssl" ]; then
        execute_command "cp -r /etc/nginx/ssl $config_backup_dir/"
    fi
    
    # 压缩配置备份
    case $COMPRESSION in
        gzip)
            execute_command "tar -czf $config_backup_dir.tar.gz -C $CURRENT_BACKUP_DIR config"
            ;;
        bzip2)
            execute_command "tar -cjf $config_backup_dir.tar.bz2 -C $CURRENT_BACKUP_DIR config"
            ;;
        xz)
            execute_command "tar -cJf $config_backup_dir.tar.xz -C $CURRENT_BACKUP_DIR config"
            ;;
    esac
    
    # 删除未压缩的目录
    execute_command "rm -rf $config_backup_dir"
    
    log_info "配置文件备份完成"
}

# 加密备份
encrypt_backup() {
    if [ "$ENCRYPT" != "true" ]; then
        return
    fi
    
    log_info "加密备份文件..."
    
    # 检查GPG密钥
    if ! gpg --list-keys | grep -q "backup@nba2k-teammates.com"; then
        log_warn "未找到备份加密密钥，跳过加密"
        return
    fi
    
    # 加密所有备份文件
    for file in "$CURRENT_BACKUP_DIR"/*; do
        if [ -f "$file" ]; then
            execute_command "gpg --trust-model always --encrypt -r backup@nba2k-teammates.com $file"
            execute_command "rm $file"
        fi
    done
    
    log_info "备份加密完成"
}

# 上传到云存储
upload_to_cloud() {
    if [ "$STORAGE_TYPE" = "local" ]; then
        return
    fi
    
    log_info "上传备份到云存储..."
    
    case $STORAGE_TYPE in
        s3)
            if [ -z "$S3_BUCKET" ]; then
                log_error "未指定S3存储桶"
                return 1
            fi
            
            local s3_path="s3://$S3_BUCKET/backups/$(basename $CURRENT_BACKUP_DIR)/"
            execute_command "aws s3 sync $CURRENT_BACKUP_DIR $s3_path"
            ;;
        oss)
            if [ -z "$OSS_BUCKET" ]; then
                log_error "未指定OSS存储桶"
                return 1
            fi
            
            local oss_path="oss://$OSS_BUCKET/backups/$(basename $CURRENT_BACKUP_DIR)/"
            execute_command "ossutil cp -r $CURRENT_BACKUP_DIR $oss_path"
            ;;
    esac
    
    log_info "云存储上传完成"
}

# 验证备份
verify_backup() {
    if [ "$VERIFY" != "true" ]; then
        return
    fi
    
    log_info "验证备份完整性..."
    
    # 验证压缩文件
    for file in "$CURRENT_BACKUP_DIR"/*; do
        if [ -f "$file" ]; then
            case "$file" in
                *.tar.gz)
                    execute_command "gzip -t $file"
                    ;;
                *.tar.bz2)
                    execute_command "bzip2 -t $file"
                    ;;
                *.tar.xz)
                    execute_command "xz -t $file"
                    ;;
            esac
        fi
    done
    
    log_info "备份验证完成"
}

# 清理旧备份
cleanup_old_backups() {
    if [ "$NO_CLEANUP" = "true" ]; then
        log_warn "跳过清理旧备份"
        return
    fi
    
    log_info "清理 $RETENTION_DAYS 天前的备份..."
    
    execute_command "find $BACKUP_DIR -maxdepth 1 -type d -name '20*' -mtime +$RETENTION_DAYS -exec rm -rf {} \;"
    
    log_info "旧备份清理完成"
}

# 生成备份报告
generate_report() {
    log_info "生成备份报告..."
    
    local report_file="$CURRENT_BACKUP_DIR/backup_report.txt"
    
    cat > "$report_file" << EOF
NBA2K队友搜索器备份报告
========================

备份时间: $(date)
备份类型: $BACKUP_TYPE
备份目录: $CURRENT_BACKUP_DIR
压缩方式: $COMPRESSION
加密状态: $ENCRYPT
存储类型: $STORAGE_TYPE
保留天数: $RETENTION_DAYS

备份文件列表:
$(ls -lh $CURRENT_BACKUP_DIR)

备份大小统计:
$(du -sh $CURRENT_BACKUP_DIR)

系统信息:
- 磁盘使用: $(df -h | grep -E '^/dev/')
- 内存使用: $(free -h)
- 负载情况: $(uptime)

EOF
    
    log_info "备份报告生成完成: $report_file"
}

# 发送通知
send_notification() {
    local status="$1"
    local message="NBA2K队友搜索器备份$status - $(date)"
    
    # 这里可以集成各种通知方式
    if [ -n "$DINGTALK_WEBHOOK" ]; then
        local payload="{\"msgtype\": \"text\", \"text\": {\"content\": \"$message\"}}"
        execute_command "curl -H 'Content-Type: application/json' -d '$payload' '$DINGTALK_WEBHOOK'"
    fi
    
    log_info "通知发送完成"
}

# 主函数
main() {
    log_info "开始执行备份任务..."
    log_info "备份类型: $BACKUP_TYPE"
    log_info "备份目录: $BACKUP_DIR"
    log_info "保留天数: $RETENTION_DAYS"
    
    check_dependencies
    create_backup_dir
    
    case $BACKUP_TYPE in
        all)
            backup_mongodb
            backup_redis
            backup_files
            backup_config
            ;;
        mongodb)
            backup_mongodb
            ;;
        redis)
            backup_redis
            ;;
        files)
            backup_files
            ;;
        config)
            backup_config
            ;;
    esac
    
    encrypt_backup
    verify_backup
    upload_to_cloud
    generate_report
    cleanup_old_backups
    
    log_info "备份任务完成！"
    log_info "备份位置: $CURRENT_BACKUP_DIR"
    
    send_notification "成功"
}

# 错误处理
trap 'log_error "备份失败！"; send_notification "失败"; exit 1' ERR

# 解析参数并执行主函数
parse_arguments "$@"
main