const { withPodfile } = require('expo/config-plugins');

/** Çalıştırıcının sürümünü ve indirildiği adresi sabitler. */
module.exports = (config) =>
  withPodfile(config, (mod) => {
    const line = "  pod 'onnxruntime-c', :podspec => '../plugins/onnxruntime/onnxruntime-c.podspec'";
    if (!mod.modResults.contents.includes(line)) mod.modResults.contents = mod.modResults.contents.replace(/^target.+do$/m, (target) => `${target}\n${line}`);
    return mod;
  });
