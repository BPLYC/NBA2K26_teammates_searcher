#!/bin/bash

# NBA2K队友搜索器 - 自动化部署脚本
# 支持开发、测试、生产环境的一键部署

set -e

# 配置变量
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$(dirname "$SCRIPT_DIR")")"
DOCKER_COMPOSE_FILE="$PROJECT_ROOT/docker-compose.yml"
ENV_FILE="$PROJECT_ROOT/.env"

# 默认配置
DEFAULT_ENVIRONMENT="development"
DEFAULT_BRANCH="main"
DEFAULT_REGISTRY="registry.cn-beijing.aliyuncs.com/nba2k-teammates"

# 颜色输出
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# 日志函数
log_info() {
    echo -e "${GREEN}[INFO]${NC} $1"
}

log_warn() {
    echo -e "${YELLOW}[WARN]${NC} $1"
}

log_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

log_debug() {
    if [ "$DEBUG" = "true" ]; then
        echo -e "${BLUE}[DEBUG]${NC} $1"
    fi
}

# 显示帮助信息
show_help() {
    cat << EOF
NBA2K队友搜索器部署脚本

用法: $0 [选项] <环境>

环境:
  development    开发环境部署
  testing        测试环境部署
  staging        预发布环境部署
  production     生产环境部署

选项:
  -h, --help              显示帮助信息
  -v, --version           显示版本信息
  -b, --branch BRANCH     指定Git分支 (默认: main)
  -r, --registry URL      指定Docker镜像仓库 (默认: $DEFAULT_REGISTRY)
  -f, --force             强制重新构建镜像
  -d, --debug             启用调试模式
  --skip-build            跳过镜像构建
  --skip-tests            跳过测试
  --skip-backup           跳过数据备份
  --dry-run               仅显示将要执行的命令，不实际执行

示例:
  $0 development                    # 部署到开发环境
  $0 production -b release/v1.0     # 从release/v1.0分支部署到生产环境
  $0 staging --force                # 强制重新构建并部署到预发布环境
  $0 production --dry-run           # 预览生产环境部署命令

EOF
}

# 解析命令行参数
parse_arguments() {
    ENVIRONMENT=""
    BRANCH="$DEFAULT_BRANCH"
    REGISTRY="$DEFAULT_REGISTRY"
    FORCE_BUILD=false
    SKIP_BUILD=false
    SKIP_TESTS=false
    SKIP_BACKUP=false
    DRY_RUN=false
    DEBUG=false

    while [[ $# -gt 0 ]]; do
        case $1 in
            -h|--help)
                show_help
                exit 0
                ;;
            -v|--version)
                echo "NBA2K队友搜索器部署脚本 v1.0.0"
                exit 0
                ;;
            -b|--branch)
                BRANCH="$2"
                shift 2
                ;;
            -r|--registry)
                REGISTRY="$2"
                shift 2
                ;;
            -f|--force)
                FORCE_BUILD=true
                shift
                ;;
            -d|--debug)
                DEBUG=true
                shift
                ;;
            --skip-build)
                SKIP_BUILD=true
                shift
                ;;
            --skip-tests)
                SKIP_TESTS=true
                shift
                ;;
            --skip-backup)
                SKIP_BACKUP=true
                shift
                ;;
            --dry-run)
                DRY_RUN=true
                shift
                ;;
            development|testing|staging|production)
                ENVIRONMENT="$1"
                shift
                ;;
            *)
                log_error "未知参数: $1"
                show_help
                exit 1
                ;;
        esac
    done

    if [ -z "$ENVIRONMENT" ]; then
        ENVIRONMENT="$DEFAULT_ENVIRONMENT"
        log_warn "未指定环境，使用默认环境: $ENVIRONMENT"
    fi
}

# 执行命令（支持dry-run模式）
execute_command() {
    local cmd="$1"
    log_debug "执行命令: $cmd"
    
    if [ "$DRY_RUN" = "true" ]; then
        echo "[DRY-RUN] $cmd"
    else
        eval "$cmd"
    fi
}

# 检查依赖
check_dependencies() {
    log_info "检查依赖..."
    
    local missing_deps=()
    
    if ! command -v docker &> /dev/null; then
        missing_deps+=("docker")
    fi
    
    if ! command -v docker-compose &> /dev/null; then
        missing_deps+=("docker-compose")
    fi
    
    if ! command -v git &> /dev/null; then
        missing_deps+=("git")
    fi
    
    if [ ${#missing_deps[@]} -gt 0 ]; then
        log_error "缺少依赖: ${missing_deps[*]}"
        log_error "请安装缺少的依赖后重试"
        exit 1
    fi
    
    log_info "依赖检查通过"
}

# 检查环境配置
check_environment() {
    log_info "检查环境配置..."
    
    if [ ! -f "$ENV_FILE" ]; then
        log_error "环境配置文件不存在: $ENV_FILE"
        log_error "请创建 .env 文件并配置必要的环境变量"
        exit 1
    fi
    
    if [ ! -f "$DOCKER_COMPOSE_FILE" ]; then
        log_error "Docker Compose文件不存在: $DOCKER_COMPOSE_FILE"
        exit 1
    fi
    
    # 检查必要的环境变量
    source "$ENV_FILE"
    local required_vars=("MONGODB_URI" "REDIS_URL" "JWT_SECRET")
    
    for var in "${required_vars[@]}"; do
        if [ -z "${!var}" ]; then
            log_error "缺少必要的环境变量: $var"
            exit 1
        fi
    done
    
    log_info "环境配置检查通过"
}

# 更新代码
update_code() {
    log_info "更新代码..."
    
    cd "$PROJECT_ROOT"
    
    # 检查Git状态
    if [ -n "$(git status --porcelain)" ]; then
        log_warn "工作目录有未提交的更改"
        if [ "$FORCE_BUILD" != "true" ]; then
            log_error "请提交或暂存更改后重试，或使用 --force 参数"
            exit 1
        fi
    fi
    
    # 切换分支并拉取最新代码
    execute_command "git fetch origin"
    execute_command "git checkout $BRANCH"
    execute_command "git pull origin $BRANCH"
    
    log_info "代码更新完成"
}

# 运行测试
run_tests() {
    if [ "$SKIP_TESTS" = "true" ]; then
        log_warn "跳过测试"
        return
    fi
    
    log_info "运行测试..."
    
    cd "$PROJECT_ROOT"
    
    # 运行单元测试
    execute_command "docker-compose -f docker-compose.test.yml up --build --abort-on-container-exit"
    
    # 检查测试结果
    if [ $? -ne 0 ] && [ "$DRY_RUN" != "true" ]; then
        log_error "测试失败"
        exit 1
    fi
    
    log_info "测试通过"
}

# 备份数据
backup_data() {
    if [ "$SKIP_BACKUP" = "true" ] || [ "$ENVIRONMENT" = "development" ]; then
        log_warn "跳过数据备份"
        return
    fi
    
    log_info "备份数据..."
    
    local backup_dir="/backup/$(date +%Y%m%d_%H%M%S)"
    
    # 备份MongoDB
    execute_command "mkdir -p $backup_dir"
    execute_command "docker exec mongodb mongodump --out $backup_dir/mongodb"
    
    # 备份Redis（如果需要）
    execute_command "docker exec redis redis-cli BGSAVE"
    execute_command "docker cp redis:/data/dump.rdb $backup_dir/redis_dump.rdb"
    
    # 备份上传文件
    if [ -d "/var/www/uploads" ]; then
        execute_command "tar -czf $backup_dir/uploads.tar.gz -C /var/www uploads"
    fi
    
    log_info "数据备份完成: $backup_dir"
}

# 构建镜像
build_images() {
    if [ "$SKIP_BUILD" = "true" ]; then
        log_warn "跳过镜像构建"
        return
    fi
    
    log_info "构建Docker镜像..."
    
    cd "$PROJECT_ROOT"
    
    local build_args=""
    if [ "$FORCE_BUILD" = "true" ]; then
        build_args="--no-cache"
    fi
    
    # 构建聊天服务镜像
    execute_command "docker build $build_args -t $REGISTRY/chat-service:$BRANCH -f chat-service/Dockerfile chat-service/"
    
    # 如果有其他服务，也在这里构建
    # execute_command "docker build $build_args -t $REGISTRY/user-service:$BRANCH -f user-service/Dockerfile user-service/"
    # execute_command "docker build $build_args -t $REGISTRY/matching-service:$BRANCH -f matching-service/Dockerfile matching-service/"
    
    log_info "镜像构建完成"
}

# 推送镜像到仓库
push_images() {
    if [ "$ENVIRONMENT" = "development" ]; then
        log_warn "开发环境跳过镜像推送"
        return
    fi
    
    log_info "推送镜像到仓库..."
    
    # 登录镜像仓库
    execute_command "docker login $REGISTRY"
    
    # 推送镜像
    execute_command "docker push $REGISTRY/chat-service:$BRANCH"
    # execute_command "docker push $REGISTRY/user-service:$BRANCH"
    # execute_command "docker push $REGISTRY/matching-service:$BRANCH"
    
    log_info "镜像推送完成"
}

# 部署服务
deploy_services() {
    log_info "部署服务..."
    
    cd "$PROJECT_ROOT"
    
    # 设置环境变量
    export ENVIRONMENT="$ENVIRONMENT"
    export IMAGE_TAG="$BRANCH"
    export REGISTRY="$REGISTRY"
    
    # 停止现有服务
    execute_command "docker-compose down"
    
    # 清理未使用的镜像（生产环境）
    if [ "$ENVIRONMENT" = "production" ]; then
        execute_command "docker image prune -f"
    fi
    
    # 启动服务
    local compose_file="docker-compose.yml"
    if [ -f "docker-compose.$ENVIRONMENT.yml" ]; then
        compose_file="docker-compose.$ENVIRONMENT.yml"
    fi
    
    execute_command "docker-compose -f $compose_file up -d"
    
    log_info "服务部署完成"
}

# 健康检查
health_check() {
    log_info "执行健康检查..."
    
    local max_attempts=30
    local attempt=1
    
    while [ $attempt -le $max_attempts ]; do
        log_debug "健康检查尝试 $attempt/$max_attempts"
        
        if [ "$DRY_RUN" = "true" ]; then
            log_info "[DRY-RUN] 健康检查通过"
            return
        fi
        
        # 检查聊天服务
        if curl -f -s http://localhost:3003/health > /dev/null; then
            log_info "聊天服务健康检查通过"
            return
        fi
        
        sleep 10
        ((attempt++))
    done
    
    log_error "健康检查失败"
    exit 1
}

# 部署后清理
post_deploy_cleanup() {
    log_info "执行部署后清理..."
    
    # 清理旧的镜像
    execute_command "docker image prune -f"
    
    # 清理旧的容器
    execute_command "docker container prune -f"
    
    # 清理旧的网络
    execute_command "docker network prune -f"
    
    log_info "清理完成"
}

# 发送部署通知
send_notification() {
    log_info "发送部署通知..."
    
    local status="$1"
    local message="NBA2K队友搜索器 $ENVIRONMENT 环境部署$status"
    
    # 这里可以集成钉钉、企业微信、邮件等通知方式
    # 示例：发送到钉钉
    if [ -n "$DINGTALK_WEBHOOK" ]; then
        local payload="{\"msgtype\": \"text\", \"text\": {\"content\": \"$message\"}}"
        execute_command "curl -H 'Content-Type: application/json' -d '$payload' '$DINGTALK_WEBHOOK'"
    fi
    
    log_info "通知发送完成"
}

# 主函数
main() {
    log_info "开始部署 NBA2K队友搜索器..."
    log_info "环境: $ENVIRONMENT"
    log_info "分支: $BRANCH"
    log_info "镜像仓库: $REGISTRY"
    
    if [ "$DRY_RUN" = "true" ]; then
        log_warn "DRY-RUN模式：仅显示命令，不实际执行"
    fi
    
    # 执行部署流程
    check_dependencies
    check_environment
    update_code
    run_tests
    backup_data
    build_images
    push_images
    deploy_services
    health_check
    post_deploy_cleanup
    
    log_info "部署完成！"
    send_notification "成功"
}

# 错误处理
trap 'log_error "部署失败！"; send_notification "失败"; exit 1' ERR

# 解析参数并执行主函数
parse_arguments "$@"
main