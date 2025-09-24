#!/bin/bash

# NBA2K队友搜索器 - SSL证书生成脚本
# 支持Let's Encrypt自动证书和自签名证书

set -e

# 配置变量
DOMAIN="nba2k-teammates.com"
EMAIL="admin@nba2k-teammates.com"
SSL_DIR="/etc/nginx/ssl"
WEBROOT="/var/www/certbot"

# 颜色输出
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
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

# 检查依赖
check_dependencies() {
    log_info "检查依赖..."
    
    if ! command -v openssl &> /dev/null; then
        log_error "OpenSSL未安装"
        exit 1
    fi
    
    if ! command -v certbot &> /dev/null; then
        log_warn "Certbot未安装，将只能生成自签名证书"
        return 1
    fi
    
    return 0
}

# 创建目录
create_directories() {
    log_info "创建SSL目录..."
    mkdir -p "$SSL_DIR"
    mkdir -p "$WEBROOT"
    chmod 755 "$SSL_DIR"
    chmod 755 "$WEBROOT"
}

# 生成自签名证书
generate_self_signed() {
    log_info "生成自签名证书..."
    
    # 生成私钥
    openssl genrsa -out "$SSL_DIR/privkey.pem" 2048
    
    # 生成证书签名请求
    openssl req -new -key "$SSL_DIR/privkey.pem" -out "$SSL_DIR/cert.csr" -subj "/C=CN/ST=Beijing/L=Beijing/O=NBA2K Teammates/OU=IT/CN=$DOMAIN"
    
    # 生成自签名证书
    openssl x509 -req -in "$SSL_DIR/cert.csr" -signkey "$SSL_DIR/privkey.pem" -out "$SSL_DIR/fullchain.pem" -days 365 \
        -extensions v3_req -extfile <(cat <<EOF
[v3_req]
keyUsage = keyEncipherment, dataEncipherment
extendedKeyUsage = serverAuth
subjectAltName = @alt_names

[alt_names]
DNS.1 = $DOMAIN
DNS.2 = www.$DOMAIN
DNS.3 = admin.$DOMAIN
DNS.4 = api.$DOMAIN
EOF
)
    
    # 清理临时文件
    rm "$SSL_DIR/cert.csr"
    
    # 设置权限
    chmod 600 "$SSL_DIR/privkey.pem"
    chmod 644 "$SSL_DIR/fullchain.pem"
    
    log_info "自签名证书生成完成"
    log_warn "注意：自签名证书不被浏览器信任，仅用于开发环境"
}

# 生成Let's Encrypt证书
generate_letsencrypt() {
    log_info "使用Let's Encrypt生成证书..."
    
    # 检查域名解析
    if ! nslookup "$DOMAIN" &> /dev/null; then
        log_error "域名 $DOMAIN 无法解析，请检查DNS配置"
        return 1
    fi
    
    # 生成证书
    certbot certonly \
        --webroot \
        --webroot-path="$WEBROOT" \
        --email "$EMAIL" \
        --agree-tos \
        --no-eff-email \
        --domains "$DOMAIN,www.$DOMAIN,admin.$DOMAIN,api.$DOMAIN" \
        --non-interactive
    
    if [ $? -eq 0 ]; then
        # 复制证书到Nginx目录
        cp "/etc/letsencrypt/live/$DOMAIN/fullchain.pem" "$SSL_DIR/"
        cp "/etc/letsencrypt/live/$DOMAIN/privkey.pem" "$SSL_DIR/"
        
        # 设置权限
        chmod 600 "$SSL_DIR/privkey.pem"
        chmod 644 "$SSL_DIR/fullchain.pem"
        
        log_info "Let's Encrypt证书生成完成"
        
        # 设置自动续期
        setup_auto_renewal
    else
        log_error "Let's Encrypt证书生成失败"
        return 1
    fi
}

# 设置自动续期
setup_auto_renewal() {
    log_info "设置证书自动续期..."
    
    # 创建续期脚本
    cat > /usr/local/bin/renew-ssl.sh << 'EOF'
#!/bin/bash
certbot renew --quiet --webroot --webroot-path=/var/www/certbot
if [ $? -eq 0 ]; then
    # 复制新证书
    cp /etc/letsencrypt/live/nba2k-teammates.com/fullchain.pem /etc/nginx/ssl/
    cp /etc/letsencrypt/live/nba2k-teammates.com/privkey.pem /etc/nginx/ssl/
    
    # 重新加载Nginx
    nginx -s reload
    
    echo "$(date): SSL证书续期成功" >> /var/log/ssl-renewal.log
else
    echo "$(date): SSL证书续期失败" >> /var/log/ssl-renewal.log
fi
EOF
    
    chmod +x /usr/local/bin/renew-ssl.sh
    
    # 添加到crontab（每天检查一次）
    (crontab -l 2>/dev/null; echo "0 2 * * * /usr/local/bin/renew-ssl.sh") | crontab -
    
    log_info "自动续期设置完成"
}

# 验证证书
verify_certificate() {
    log_info "验证证书..."
    
    if [ ! -f "$SSL_DIR/fullchain.pem" ] || [ ! -f "$SSL_DIR/privkey.pem" ]; then
        log_error "证书文件不存在"
        return 1
    fi
    
    # 检查证书有效性
    if openssl x509 -in "$SSL_DIR/fullchain.pem" -text -noout &> /dev/null; then
        log_info "证书格式正确"
        
        # 显示证书信息
        echo "证书信息："
        openssl x509 -in "$SSL_DIR/fullchain.pem" -text -noout | grep -E "(Subject:|Issuer:|Not Before:|Not After:|DNS:)"
        
        # 检查私钥匹配
        cert_hash=$(openssl x509 -in "$SSL_DIR/fullchain.pem" -pubkey -noout | openssl md5)
        key_hash=$(openssl rsa -in "$SSL_DIR/privkey.pem" -pubout 2>/dev/null | openssl md5)
        
        if [ "$cert_hash" = "$key_hash" ]; then
            log_info "证书和私钥匹配"
        else
            log_error "证书和私钥不匹配"
            return 1
        fi
    else
        log_error "证书格式错误"
        return 1
    fi
}

# 生成DH参数
generate_dhparam() {
    log_info "生成DH参数（这可能需要几分钟）..."
    
    if [ ! -f "$SSL_DIR/dhparam.pem" ]; then
        openssl dhparam -out "$SSL_DIR/dhparam.pem" 2048
        chmod 644 "$SSL_DIR/dhparam.pem"
        log_info "DH参数生成完成"
    else
        log_info "DH参数已存在，跳过生成"
    fi
}

# 主函数
main() {
    log_info "开始SSL证书配置..."
    
    # 检查是否为root用户
    if [ "$EUID" -ne 0 ]; then
        log_error "请使用root权限运行此脚本"
        exit 1
    fi
    
    create_directories
    
    # 检查参数
    case "${1:-auto}" in
        "letsencrypt"|"le")
            if check_dependencies; then
                generate_letsencrypt
            else
                log_error "无法使用Let's Encrypt，请安装certbot"
                exit 1
            fi
            ;;
        "self-signed"|"self")
            generate_self_signed
            ;;
        "auto")
            if check_dependencies; then
                log_info "尝试使用Let's Encrypt..."
                if ! generate_letsencrypt; then
                    log_warn "Let's Encrypt失败，回退到自签名证书"
                    generate_self_signed
                fi
            else
                log_info "使用自签名证书..."
                generate_self_signed
            fi
            ;;
        *)
            echo "用法: $0 [letsencrypt|self-signed|auto]"
            echo "  letsencrypt  - 使用Let's Encrypt生成证书"
            echo "  self-signed  - 生成自签名证书"
            echo "  auto         - 自动选择（默认）"
            exit 1
            ;;
    esac
    
    # 验证证书
    if verify_certificate; then
        generate_dhparam
        log_info "SSL证书配置完成！"
        log_info "证书位置: $SSL_DIR/"
        log_info "请重启Nginx以应用新证书"
    else
        log_error "证书验证失败"
        exit 1
    fi
}

# 执行主函数
main "$@"