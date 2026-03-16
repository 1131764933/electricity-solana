const webpack = require('webpack');
const path = require('path');

module.exports = {
  webpack: {
    configure: (config) => {
      config.resolve.fallback = {
        ...config.resolve.fallback,
        crypto: require.resolve('crypto-browserify'),
        stream: require.resolve('stream-browserify'),
        buffer: require.resolve('buffer/'),
      };
      // ESM 包请求 'process/browser' 时必须解析到带扩展名的文件
      config.resolve.alias = {
        ...config.resolve.alias,
        'process/browser': path.resolve(__dirname, 'node_modules/process/browser.js'),
      };
      // 避免 ESM 对 node_modules 要求“完全限定路径”导致 process/browser 等解析失败
      config.resolve.fullySpecified = false;
      config.plugins.push(
        new webpack.ProvidePlugin({
          Buffer: ['buffer', 'Buffer'],
          process: 'process/browser',
        })
      );
      return config;
    },
  },
};
