const { validationResult } = require('express-validator');
const { BusinessError } = require('./errorHandler');

/**
 * 验证请求参数中间件
 */
const validateRequest = (req, res, next) => {
  const errors = validationResult(req);
  
  if (!errors.isEmpty()) {
    const errorMessages = errors.array().map(error => ({
      field: error.param,
      message: error.msg,
      value: error.value
    }));
    
    throw new BusinessError('请求参数验证失败', 'VALIDATION_ERROR', 400, errorMessages);
  }
  
  next();
};

module.exports = {
  validateRequest
};