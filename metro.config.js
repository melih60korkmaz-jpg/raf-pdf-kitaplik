// PDF motoru tek bir HTML varlığı, Ema modeli ONNX dosyaları olarak pakete girer.
const { getDefaultConfig } = require('expo/metro-config');
const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push('html', 'onnx');
module.exports = config;
